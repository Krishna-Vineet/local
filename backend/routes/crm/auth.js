// ============================================================
// CRM authentication — v2 contract.
//
// Fixes:
//   #1  suspended organizations CAN log in (limited + read-only)
//   #2  banned organizations CANNOT log in / are logged out immediately
//   #26 lastLoginAt is stored and returned correctly (real Date → ISO)
//   #29/#30 banned detection happens during session validation
//   #14 normalised roles in the session payload
// ============================================================

import express from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import sgMail from '@sendgrid/mail';
import User from '../../models/User.js';
import Organization from '../../models/Organization.js';
import Subscription from '../../models/Subscription.js';
import {
  requireAuth, issueToken, issueAccessToken, issueRefreshToken, hashToken, bumpSessionVersion,
} from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { loginSchema, refreshSchema } from '../../schemas/index.js';
import { normalizeRole, permissionsFor, ROLE_LABELS } from '../../config/permissions.js';
import { planSummary } from '../../services/planService.js';
import { isPendingDeletion, cancelDeletionViaSignIn } from '../../services/accountDeletionService.js';
import { writeAudit } from '../../utils/auditLogger.js';
import { asyncRoute } from '../../utils/httpError.js';

const router = express.Router();

// Cryptographically secure 6-digit OTP generator
const generateOTP = () => crypto.randomInt(100000, 1000000).toString();

async function sendOtpEmail(to, otp, purpose = 'Password Reset') {
  if (!process.env.SENDGRID_API_KEY) {
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[DEV OTP] ${purpose} code for ${to}: ${otp}`);
    }
    return;
  }
  const fromEmail = process.env.EMAIL_FROM_ADDRESS || 'noreply@happypix.com.au';
  const fromName = process.env.EMAIL_FROM_NAME || 'HappyPix';
  const replyTo = process.env.EMAIL_REPLY_TO || 'support@happypix.com.au';
  try {
    sgMail.setApiKey(process.env.SENDGRID_API_KEY);
    await sgMail.send({
      to,
      from: { email: fromEmail, name: fromName },
      replyTo: { email: replyTo, name: 'HappyPix Support' },
      subject: `HappyPix ${purpose} Code`,
      trackingSettings: {
        clickTracking: { enable: false, enableText: false },
        openTracking: { enable: false },
      },
      text: `Your HappyPix ${purpose.toLowerCase()} verification code is: ${otp}\n\nThis code expires in 10 minutes. Do not share it with anyone.\nIf you did not request this, contact ${replyTo}.\n\nHappyPix · https://happypix.com.au`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px 24px; background: #ffffff; border: 1px solid #eaeaea; border-radius: 12px; color: #111827;">
          <h2 style="margin: 0 0 12px; font-size: 20px;">HappyPix ${purpose}</h2>
          <p style="margin: 0 0 18px; color: #4b5563; font-size: 14px; line-height: 1.5;">Use the verification code below to continue:</p>
          <div style="font-family: monospace; font-size: 28px; font-weight: 700; letter-spacing: 5px; padding: 14px 24px; background: #f4f4f5; display: inline-block; border-radius: 8px;">${otp}</div>
          <p style="margin: 18px 0 0; color: #6b7280; font-size: 13px; line-height: 1.5;">
            This code expires in 10 minutes. If you did not request this, please ignore this email or contact ${replyTo}.
          </p>
          <hr style="border: none; border-top: 1px solid #f0f0f0; margin: 20px 0 12px;" />
          <p style="margin: 0; color: #9ca3af; font-size: 12px;">HappyPix · happypix.com.au</p>
        </div>
      `,
    });
  } catch (err) {
    console.error(`[Auth] Failed to send ${purpose} email:`, err.message);
  }
}

// Rate limiters for brute-force defense
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please try again in 15 minutes.' },
});

const otpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many reset code requests. Please wait 15 minutes before requesting again.' },
});

const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification attempts. Please wait 15 minutes.' },
});

const SESSION_MIN = Math.max(5, Number(process.env.SESSION_TTL_MIN) || 480);

function passwordPolicyError(password) {
  const value = String(password || '');
  if (value.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return 'Password must contain at least one letter and one number.';
  return null;
}

function normalizeIp(req) {
  const raw = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || null;
  if (!raw) return null;
  const first = String(raw).split(',')[0].trim();
  return first === '::1' ? '127.0.0.1' : first;
}

/** Public user shape — issue #26: lastLoginAt returned from storage. */
function userView(user) {
  const role = normalizeRole(user.role) || user.role;
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role,
    roleLabel: ROLE_LABELS[role] || role,
    organizationId: user.organizationId ? String(user.organizationId) : null,
    status: user.status,
    phoneNumber: user.phoneNumber || null,
    profilePhotoUrl: user.profilePhotoUrl || user.photoUrl || null,
    createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : null,
    lastLoginAt: user.lastLoginAt ? new Date(user.lastLoginAt).toISOString() : null,
  };
}

function setSessionCookie(res, token) {
  res.cookie('hp_admin_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 15 * 60 * 1000, // 15 minutes for access token
  });
}

function setRefreshTokenCookie(res, refreshToken) {
  res.cookie('hp_refresh_token', refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  });
}

/** Shared session payload so /login and /me can never disagree. */
async function sessionPayload(req, user) {
  const role = normalizeRole(user.role) || user.role;
  const payload = {
    user: userView(user),
    permissions: permissionsFor(role),
    expiresInMin: SESSION_MIN,
  };

  if (!user.organizationId) {
    payload.organization = null;
    payload.user = { ...payload.user, orgName: null, planStatus: null };
    payload.orgStatus = 'active';
    payload.readOnly = false;
    return payload;
  }

  const org = req.organization || await Organization.findById(user.organizationId);
  if (!org) {
    const error = new Error('Your organization is no longer available.');
    error.status = 403;
    error.code = 'ORG_MISSING';
    throw error;
  }

  // Issue #2/#29: banned organizations are detected during session validation.
  if (org.status === 'banned') {
    const error = new Error('This organization has been banned. Contact HappyPix support.');
    error.status = 403;
    error.code = 'ORG_BANNED';
    error.banned = true;
    error.suspendReason = org.suspendReason || null;
    throw error;
  }

  const subscription = await Subscription.findOne({ organizationId: org._id }).sort({ createdAt: -1 });
  const plan = await planSummary(org, subscription);

  payload.organization = {
    id: String(org._id),
    name: org.name,
    ownerName: org.ownerName || user.name,
    email: org.email,
    country: org.country || 'IN',
    logoUrl: org.logoUrl || null,
    plan: plan.plan,
    planName: plan.planName,
    planStatus: plan.status,
    addons: plan.activeAddons || org.addons || [],
    aiCredits: Number(org.aiCredits) || 0,
    deviceLimit: plan.deviceLimit,
    eventLimit: plan.eventLimit,
  };
  // The CRM navbar/Profile read orgName/planStatus off the user object;
  // keep them on the session user so /login and /me always carry them
  // (previously only a separate `organization` field had the name, and
  // session revalidation wiped the frontend's backfilled copy).
  payload.user = {
    ...payload.user,
    orgName: payload.organization.name,
    plan: plan.plan,
    planStatus: payload.organization.planStatus,
    aiCredits: Number(org.aiCredits) || 0,
  };
  payload.orgStatus = org.status || 'active';
  // Issue #1: suspended organizations are read-only, not locked out.
  payload.readOnly = org.status === 'suspended';
  if (payload.readOnly) {
    payload.notice = {
      kind: 'suspended',
      title: 'Your organization is suspended',
      message: org.suspendReason
        ? `Reason: ${org.suspendReason}. Account details remain visible, but creating or editing events, devices, coupons, defaults, support requests and team members is disabled until HappyPix restores the organization.`
        : 'Account details remain visible, but creating or editing events, devices, coupons, defaults, support requests and team members is disabled until HappyPix restores the organization.',
    };
  }
  return payload;
}

// ─── LOGIN & SESSION ────────────────────────────────────────────
 
router.post('/login', authLimiter, validate(loginSchema), asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.', code: 'MISSING_CREDENTIALS' });
  }

  const user = await User.findOne({ email });
  if (!user || !(await user.comparePassword(password))) {
    await writeAudit({
      actorId: user ? user._id : null,
      actorName: user ? user.name : email || 'unknown',
      actorRole: user ? user.role : 'GUEST',
      organizationId: user ? user.organizationId : null,
      action: 'platform.auth.login_failed',
      entity: 'user',
      summary: `Failed sign-in attempt for ${email || '(empty email)'}`,
      severity: 'warn',
      ip: normalizeIp(req),
    });
    return res.status(401).json({ error: 'Invalid email or password.', code: 'INVALID_CREDENTIALS' });
  }

  if (user.status !== 'active') {
    return res.status(403).json({ error: 'Account is deactivated. Contact your administrator.', code: 'ACCOUNT_DEACTIVATED' });
  }

  // Issue #2: banned organizations are blocked at login with a clear message.
  if (user.organizationId) {
    const org = await Organization.findById(user.organizationId);
    if (!org) {
      return res.status(403).json({ error: 'Your organization is no longer available.', code: 'ORG_MISSING' });
    }
    if (org.status === 'banned') {
      await writeAudit({
        actorId: user._id,
        actorName: user.name,
        actorRole: user.role,
        organizationId: org._id,
        action: 'organization.auth.blocked',
        entity: 'organization',
        summary: `Blocked CRM sign-in — organization “${org.name}” is banned`,
        severity: 'danger',
        ip: normalizeIp(req),
      });
      return res.status(403).json({
        error: org.suspendReason
          ? `This organization has been banned: ${org.suspendReason}. Contact HappyPix support.`
          : 'This organization has been banned. Contact HappyPix support.',
        code: 'ORG_BANNED',
        banned: true,
        organization: { id: String(org._id), name: org.name },
      });
    }

    // ─── Self-service deletion window ────────────────────────────
    // A scheduled deletion freezes the tenant (`status: 'paused'`). The
    // operator was told, verbatim, "sign in to the CRM to stop deletion" —
    // so a successful sign-in is the cancellation, not a separate button
    // hidden in settings. Only the account that requested it can cancel,
    // and only by proving the password with this very request.
    //
    // This runs before the token pair is issued so the session that comes
    // back already sees a restored, `active` organization.
    if (isPendingDeletion(org)) {
      if (user.role !== 'ORG_ADMIN') {
        return res.status(403).json({
          error: `“${org.name}” is scheduled for deletion. An Organization Admin must sign in to stop it.`,
          code: 'ORG_PENDING_DELETION',
          pendingDeletion: {
            scheduledFor: org.deletionScheduledFor,
            organizationName: org.name,
          },
        });
      }
      const cancelled = await cancelDeletionViaSignIn(org, user._id);
      if (cancelled) {
        await writeAudit({
          actorId: user._id,
          actorName: user.name,
          actorRole: user.role,
          organizationId: org._id,
          action: 'organization.deletion.cancelled',
          entity: 'organization',
          summary: `Deletion stopped — ${user.name} signed back in to “${org.name}”`,
          ip: normalizeIp(req),
        });
      }
    }
  }

  // Issue #26: store the real login timestamp (Date) — never a placeholder.
  user.lastLoginAt = new Date();

  // Two-token system: 15-minute access token + 30-day hashed refresh token
  const accessToken = issueAccessToken(user);
  const refreshToken = await issueRefreshToken(user, normalizeIp(req));
  await user.save();

  setSessionCookie(res, accessToken);
  setRefreshTokenCookie(res, refreshToken);

  req.user = user;
  req.organization = user.organizationId ? await Organization.findById(user.organizationId) : null;
  const payload = await sessionPayload(req, user);

  await writeAudit({
    actorId: user._id,
    actorName: user.name,
    actorRole: user.role,
    organizationId: user.organizationId || null,
    action: user.organizationId ? 'organization.auth.login' : 'platform.auth.login',
    entity: 'user',
    summary: `${user.name} signed in to CRM`,
    ip: normalizeIp(req),
  });

  res.json({
    token: accessToken,
    accessToken,
    refreshToken,
    expiresInMin: 15,
    ...payload,
  });
}));

router.post('/refresh', validate(refreshSchema), asyncRoute(async (req, res) => {
  const rawRefreshToken = req.body?.refreshToken || req.cookies?.hp_refresh_token;
  if (!rawRefreshToken) {
    return res.status(400).json({ error: 'Refresh token is required.', code: 'MISSING_REFRESH_TOKEN' });
  }

  const tokenHash = hashToken(rawRefreshToken);
  const user = await User.findOne({ 'refreshTokens.tokenHash': tokenHash });

  if (!user) {
    return res.status(401).json({
      error: 'Invalid or expired refresh token. Please sign in again.',
      code: 'INVALID_REFRESH_TOKEN',
    });
  }

  // Check token entry and expiry
  const tokenEntry = (user.refreshTokens || []).find((t) => t.tokenHash === tokenHash);
  if (!tokenEntry || new Date(tokenEntry.expiresAt) <= new Date()) {
    user.refreshTokens = (user.refreshTokens || []).filter((t) => t.tokenHash !== tokenHash);
    await user.save();
    return res.status(401).json({
      error: 'Refresh token has expired. Please sign in again.',
      code: 'TOKEN_EXPIRED',
    });
  }

  if (user.status !== 'active') {
    return res.status(403).json({ error: 'Account is deactivated. Contact your administrator.', code: 'ACCOUNT_DEACTIVATED' });
  }

  if (user.organizationId) {
    const org = await Organization.findById(user.organizationId);
    if (!org) {
      return res.status(403).json({ error: 'Your organization is no longer available.', code: 'ORG_MISSING' });
    }
    if (org.status === 'banned') {
      return res.status(403).json({
        error: org.suspendReason
          ? `This organization has been banned: ${org.suspendReason}. Contact HappyPix support.`
          : 'This organization has been banned. Contact HappyPix support.',
        code: 'ORG_BANNED',
        banned: true,
      });
    }
  }

  // Rotate tokens: remove old token, issue new access & refresh tokens
  user.refreshTokens = (user.refreshTokens || []).filter((t) => t.tokenHash !== tokenHash);
  const newAccessToken = issueAccessToken(user);
  const newRefreshToken = await issueRefreshToken(user, normalizeIp(req));
  await user.save();

  setSessionCookie(res, newAccessToken);
  setRefreshTokenCookie(res, newRefreshToken);

  res.json({
    token: newAccessToken,
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
    expiresInMin: 15,
  });
}));

router.get('/me', requireAuth, asyncRoute(async (req, res) => {
  const payload = await sessionPayload(req, req.user);
  res.json(payload);
}));

router.post('/logout', requireAuth, asyncRoute(async (req, res) => {
  // Invalidate token server-side immediately
  req.user.sessionVersion = (Number(req.user.sessionVersion) || 0) + 1;
  const rawRefreshToken = req.body?.refreshToken || req.cookies?.hp_refresh_token;
  if (rawRefreshToken) {
    const tokenHash = hashToken(rawRefreshToken);
    req.user.refreshTokens = (req.user.refreshTokens || []).filter((t) => t.tokenHash !== tokenHash);
  }
  await req.user.save();

  res.clearCookie('hp_admin_token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  });
  res.clearCookie('hp_refresh_token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  });
  await writeAudit({
    req,
    action: req.user.organizationId ? 'organization.auth.logout' : 'platform.auth.logout',
    entity: 'user',
    summary: `${req.user.name} signed out of CRM`,
  });
  res.json({ ok: true });
}));

// ─── PROFILE & PASSWORD ─────────────────────────────────────────

router.put('/profile', requireAuth, asyncRoute(async (req, res) => {
  const { name, profilePhotoUrl, phoneNumber } = req.body;
  if (name) req.user.name = String(name).trim().slice(0, 80);
  if (profilePhotoUrl !== undefined) req.user.profilePhotoUrl = profilePhotoUrl || null;
  if (phoneNumber !== undefined) req.user.phoneNumber = phoneNumber ? String(phoneNumber).trim().slice(0, 20) : null;
  await req.user.save();
  res.json({ user: userView(req.user) });
}));

router.post('/password', requireAuth, asyncRoute(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Current and new passwords required.' });
  const policy = passwordPolicyError(newPassword);
  if (policy) return res.status(400).json({ error: policy });
  if (!(await req.user.comparePassword(currentPassword))) {
    return res.status(400).json({ error: 'Your current password is incorrect.' });
  }
  req.user.password = newPassword;
  req.user.sessionVersion = (Number(req.user.sessionVersion) || 0) + 1; // other sessions sign out
  await req.user.save();
  const token = issueToken(req.user);
  setSessionCookie(res, token);
  await writeAudit({ req, action: 'platform.auth.password_change', entity: 'user', summary: `${req.user.name} changed their password`, severity: 'warn' });
  res.json({ ok: true, token });
}));

// ─── FORGOT PASSWORD / RESET ────────────────────────────────────

router.post('/forgot-password', otpRequestLimiter, asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').toLowerCase().trim();
  if (!email) return res.status(400).json({ error: 'Email is required.' });
  const user = await User.findOne({ email });
  if (!user || user.status !== 'active') return res.status(200).json({ ok: true, delivery: 'email' });

  const otp = generateOTP();
  user.forgotPasswordCodeHash = await bcrypt.hash(otp, 10);
  user.forgotPasswordCodeExpires = new Date(Date.now() + 10 * 60 * 1000);
  user.forgotPasswordAttempts = 0;
  await user.save();
  await sendOtpEmail(user.email, otp, 'Password Reset');
  await writeAudit({ req, actorId: user._id, actorName: user.name, actorRole: user.role, organizationId: user.organizationId, action: 'platform.auth.forgot_password', entity: 'user', summary: `Password reset code issued for ${user.name}`, severity: 'warn' });
  res.json({ ok: true, delivery: 'email' });
}));

router.post('/reset-password', otpVerifyLimiter, asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').toLowerCase().trim();
  const code = String(req.body.code || '').trim();
  const newPassword = String(req.body.newPassword || '');
  const user = await User.findOne({ email });
  if (!user || !user.forgotPasswordCodeHash || !user.forgotPasswordCodeExpires) {
    return res.status(400).json({ error: 'Invalid or expired reset code.' });
  }
  if (Date.now() > new Date(user.forgotPasswordCodeExpires).getTime()) {
    return res.status(400).json({ error: 'This reset code has expired. Request a new one.' });
  }
  if (!(await bcrypt.compare(code, user.forgotPasswordCodeHash))) {
    user.forgotPasswordAttempts = (user.forgotPasswordAttempts || 0) + 1;
    if (user.forgotPasswordAttempts >= 5) {
      user.forgotPasswordCodeHash = null;
      user.forgotPasswordCodeExpires = null;
      user.forgotPasswordAttempts = 0;
      await user.save();
      return res.status(400).json({ error: 'Too many incorrect attempts. This reset code has been invalidated for security. Please request a new code.' });
    }
    await user.save();
    return res.status(400).json({ error: `Invalid reset code. ${5 - user.forgotPasswordAttempts} attempt(s) remaining.` });
  }
  const policy = passwordPolicyError(newPassword);
  if (policy) return res.status(400).json({ error: policy });

  user.password = newPassword;
  user.forgotPasswordCodeHash = null;
  user.forgotPasswordCodeExpires = null;
  user.forgotPasswordAttempts = 0;
  await user.save();
  // A reset signs out every existing session (issue #30 sibling rule).
  if (user.organizationId) await bumpSessionVersion(user.organizationId).catch(() => {});
  res.clearCookie('hp_admin_token');
  await writeAudit({ req, actorId: user._id, actorName: user.name, actorRole: user.role, organizationId: user.organizationId, action: 'platform.auth.password_reset', entity: 'user', summary: `${user.name} reset their password`, severity: 'warn' });
  res.json({ ok: true });
}));

// ─── EMAIL CHANGE (OTP flow) ────────────────────────────────────

router.post('/email/change-request', requireAuth, otpRequestLimiter, asyncRoute(async (req, res) => {
  const { newEmail, currentPassword } = req.body;
  if (!newEmail || !currentPassword) return res.status(400).json({ error: 'Missing fields.' });
  if (!(await req.user.comparePassword(currentPassword))) {
    return res.status(400).json({ error: 'Your current password is incorrect.' });
  }
  const target = String(newEmail).toLowerCase().trim();
  if (await User.findOne({ email: target, _id: { $ne: req.user._id } })) {
    return res.status(409).json({ error: 'That email is already in use by another account.' });
  }
  const otp = generateOTP();
  req.user.emailChangeCodeHash = await bcrypt.hash(otp, 10);
  req.user.emailChangeCodeExpires = new Date(Date.now() + 10 * 60 * 1000);
  req.user.emailChangePending = target;
  req.user.emailChangeAttempts = 0;
  await req.user.save();
  await sendOtpEmail(target, otp, 'Email Change');
  res.json({ ok: true, delivery: 'email', newEmail: target });
}));

router.post('/email/change-confirm', requireAuth, otpVerifyLimiter, asyncRoute(async (req, res) => {
  const { code } = req.body;
  if (!code || !req.user.emailChangeCodeHash) return res.status(400).json({ error: 'Invalid or expired verification code.' });
  if (Date.now() > new Date(req.user.emailChangeCodeExpires).getTime()) {
    return res.status(400).json({ error: 'This verification code has expired. Request a new one.' });
  }
  if (!(await bcrypt.compare(code, req.user.emailChangeCodeHash))) {
    req.user.emailChangeAttempts = (req.user.emailChangeAttempts || 0) + 1;
    if (req.user.emailChangeAttempts >= 5) {
      req.user.emailChangeCodeHash = null;
      req.user.emailChangeCodeExpires = null;
      req.user.emailChangePending = null;
      req.user.emailChangeAttempts = 0;
      await req.user.save();
      return res.status(400).json({ error: 'Too many incorrect attempts. This verification code has been invalidated for security.' });
    }
    await req.user.save();
    return res.status(400).json({ error: `Invalid verification code. ${5 - req.user.emailChangeAttempts} attempt(s) remaining.` });
  }
  const pending = req.user.emailChangePending;
  if (!pending) return res.status(400).json({ error: 'No email change is pending.' });
  if (await User.findOne({ email: pending, _id: { $ne: req.user._id } })) {
    return res.status(409).json({ error: 'That email was just claimed by another account. Start again.' });
  }
  req.user.email = pending;
  req.user.emailChangeCodeHash = null;
  req.user.emailChangeCodeExpires = null;
  req.user.emailChangePending = null;
  req.user.emailChangeAttempts = 0;
  await req.user.save();
  await writeAudit({ req, action: 'platform.auth.email_changed', entity: 'user', summary: `Email changed for ${req.user.name} → ${pending}`, severity: 'warn' });
  res.json({ ok: true, user: userView(req.user) });
}));

export default router;
export { userView, sessionPayload, passwordPolicyError };
