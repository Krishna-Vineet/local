# HappyPix — Complete Project Infrastructure, Environment & Subscription Cost Audit

**Prepared For:** Executive Leadership & Technical Operations  
**Audit Date:** 2026-12-04  
**Repository Audited:** `c:\HappypixV2` (HappyPix SaaS Platform — Multi-Tenant Photo-Booth Operating System)  
**Currency & FX Baseline:** Indian Rupees (INR, ₹) converted at **1 USD = ₹92.85** and **1 AUD = ₹61.20** (live mid-market rates verified on 2026-12-04).  
**Tax & FX Note:** Base prices exclude taxes. Foreign USD/AUD SaaS charges in India typically incur **18% GST** (or **~2%–3.5% bank forex markup + 18% GST on markup**). Both **Base INR** and **Estimated Effective INR (Incl. 18% GST/FX buffer)** are reported in all budget summaries.

---

## 1. Executive Summary

HappyPix is a **multi-tenant B2B2C SaaS platform** for commercial photo-booth operators. Unlike a single-app website, it comprises **six web/API deployments**, a **cross-platform React Native booth app** (Android tablets + iPadOS), a **Windows/macOS Electron kiosk app** with native DSLR and dye-sublimation printer bridges, a **shared MongoDB Atlas cluster**, **Cloudinary media storage/CDN**, **AI template generation (Groq + Together AI FLUX)**, **dual Indian payment gateways (Razorpay + Cashfree)**, and **multi-channel guest delivery (Email, WhatsApp, SMS, QR)**.

### Key Audit Findings

1. **Services Identified:** **21 external services, accounts, certificates, and hardware SDKs** were identified across source code and deployment documentation:
   - **9 Mandatory Paid/Usage Services** for a compliant commercial launch (domains, email hosting, Vercel Pro, MongoDB Atlas, Cloudinary, SendGrid, Groq, Together AI, Google Play Console).
   - **4 Strongly Recommended Paid Services** for production reliability, desktop/iPad shipping, and observability (Apple Developer Program, Windows Azure Artifact Signing, Sentry, Better Stack).
   - **8 Optional / Feature-Dependent or Free Services** (Razorpay transaction-only, Cashfree transaction-only, Meta WhatsApp Cloud API, Twilio SMS, GitHub Team, xAI image fallback, remove.bg API, Cloudflare Free DNS).
2. **Critical Cost & Compliance Traps Found:**
   - **Vercel Hobby ($0) is illegal for commercial SaaS** and blocks sub-daily cron jobs. Commercial launch requires **Vercel Pro** (₹1,857/seat/month base).
   - **SendGrid's permanent free tier no longer exists** (now a 60-day trial of 100 emails/day). Signup email verification and password reset OTPs fail or skip silently without **SendGrid Essentials** (₹1,852/month base).
   - **SiteGround renews at 6× the promo rate:** Year 1 promo is ~₹3,331/year, jumping to **₹20,044/year** in Year 2 for mail-only hosting (`happypix.com.au`).
   - **Storage Architecture Mismatch:** Planning docs (`SCALABILITY_PLAN.md`) still model **AWS S3**, whereas the live codebase uses **Cloudinary** (`s3.js` is a compatibility wrapper delegating to Cloudinary). Cloudinary's Free tier (25 credits) will be exhausted quickly once real events upload 7.35 MB per session.
   - **Missing Production Safeguards:** Zero error tracking (Sentry), zero uptime alerting, zero CI/CD workflows (`.github/workflows`), missing `vercel.json` SPA rewrites in `crm/`, `docs-site/`, and `booth-demo/`, and unconfigured `CRON_SECRET` / `RAZORPAY_WEBHOOK_SECRET` in `backend/.env`.

### Budget Snapshot (INR)

| Budget Tier | One-Time Setup (Base) | Monthly Cost (Base) | Monthly Cost (Incl. ~18% GST/FX) | Annual Renewals Yr 1 (Base) | **Estimated First-Year Total (Base)** | **Estimated First-Year Total (Incl. ~18% GST/FX)** |
|---|---:|---:|---:|---:|---:|---:|
| **Minimum Production** | ₹4,309 | **₹5,902/mo** | **₹6,964/mo** | ₹3,331/yr | **₹74,760** | **₹88,217** |
| **Recommended Production** | ₹4,309 | **₹25,191/mo** | **₹29,725/mo** | ₹12,523/yr | **₹3,19,124** | **₹3,76,566** |
| **Growth-Ready Production** | ₹4,309 | **₹1,12,099/mo** | **₹1,32,277/mo** | ₹12,523/yr *(Yr 2+: ₹32,081)* | **₹13,62,020** | **₹16,07,184** |

---

## 2. Project Architecture Overview

```
                               ┌─────────────────────────────────────────┐
                               │         HAPPYPIX SAAS ECOSYSTEM         │
                               └────────────────────┬────────────────────┘
                                                    │
      ┌────────────────┬───────────────┬────────────┴────────────┬──────────────────┐
      ▼                ▼               ▼                         ▼                  ▼
 Public Website       CRM        Docs & Demo             RN Booth App        Electron Kiosk
 (website/)          (crm/)   (docs-site/, booth-demo/) (client-app/)         (electron/)
 React 18+Vite    React 18+Vite     React 18+Vite      RN 0.86 (Android/iOS) React 19 + Win/Mac
      │                │               │                         │                  │
      ▼                │               │                         │                  │
 website-backend/      └───────────────┴─────────────────────────┴──────────────────┘
 (Express 5 API)                                      │
      │                                               ▼
      │                                           backend/
      │                                  (Main Express 5 + Cron API)
      │                                               │
      └───────────────────────┬───────────────────────┴──────────────────────┐
                              ▼                                              ▼
               ┌─────────────────────────────┐              ┌──────────────────────────────┐
               │   Shared Data & Media       │              │   External APIs & Gateways   │
               │ • MongoDB Atlas (25 models) │              │ • Razorpay & Cashfree (INR)  │
               │ • Cloudinary (photos/art)   │              │ • SendGrid, Twilio, WhatsApp │
               └─────────────────────────────┘              │ • Groq LLM + Together FLUX.2 │
                                                            └──────────────────────────────┘
```

### Architectural Characteristics Verified in Code

- **Split Dual-Backend Pattern:** `website-backend/` handles unauthenticated public flows (plans catalogue, public checkout, leads, 24h guest downloads) while `backend/` handles authenticated multi-tenant CRM APIs, booth pairing/snapshots, payments, AI template generation, and account deletion. Both connect to the **exact same `MONGODB_URI`** and **same Cloudinary account**.
- **Serverless vs. Long-Lived Runtime:** Both backends export an Express 5 app with Vercel serverless handlers (`backend/vercel.json`, `website-backend/vercel.json`) and cached MongoDB connections. Scheduled expiration & account-deletion sweeps use `backend/services/CronService.js` via `/api/cron/check-expirations` (Vercel Cron at `0 0 * * *`).
- **Offline-First Edge Booths:** Both `client-app` (Android/iPad) and `electron` (Windows/macOS) download event snapshots, composite 300 DPI prints locally, drive local printers/DSLRs, and queue photo uploads.
- **No CI/CD, Caching, or APM Yet:** No `.github/workflows/`, Redis cache, Sentry SDK, or external log drains exist in the repository.

---

## 3. Complete Project Structure

| Folder / Module | Type | Tech Stack | Production Purpose |
|---|---|---|---|
| [`backend/`](file:///c:/HappypixV2/backend/package.json) | Main REST API | Node.js ESM, Express 5.2, Mongoose 9.4, Sharp 0.35 | Multi-tenant CRM API, RBAC, booth API, payments, AI templates, cron purge |
| [`website-backend/`](file:///c:/HappypixV2/website-backend/package.json) | Public REST API | Node.js ESM, Express 5.2, Mongoose 9.4, Razorpay 2.9 | Public plans, signup OTP, Razorpay checkout/webhooks, guest downloads, leads |
| [`website/`](file:///c:/HappypixV2/website/package.json) | Public Web App | React 18.3, Vite 5.4, React Router 6, Framer Motion 11 | Marketing site, plan checkout, customer portal, `/download/:id`, `/account/delete` |
| [`crm/`](file:///c:/HappypixV2/crm/package.json) | Admin & Operator SaaS | React 18.3, Vite 5.4, zero UI libraries | 5-role RBAC console (Platform Owner/Admin/Support + Org Admin/Manager), 21 screens |
| [`booth-demo/`](file:///c:/HappypixV2/booth-demo/package.json) | Interactive Demo Web App | React 18.3, Vite 5.4, `qrcode.react` | Public browser-based booth walkthrough (`demo.happypix.com.au`) |
| [`docs-site/`](file:///c:/HappypixV2/docs-site/package.json) | Documentation Portal | React 18.3, Vite 7.3 | Operator & hardware documentation (`docs.happypix.com.au`) |
| [`client-app/`](file:///c:/HappypixV2/client-app/package.json) | Mobile Monorepo | pnpm 9, Turborepo 2, React Native 0.86, XState 5, Skia 2.6 | Cross-platform booth app (`apps/booth`) + 7 workspace packages (`api`, `camera-core`, `printer-core`, `kiosk-core`, `state-machine`, `types`, `ui`) for Android & iPadOS |
| [`electron/`](file:///c:/HappypixV2/electron/package.json) | Desktop Kiosk App | Electron 44.4, React 19.2, Vite 7.3, `electron-builder` 26.15 | Windows/macOS/Linux kiosk app, LAN Print/Camera Bridge (`:9123`), Nikon/Canon/DNP native bridges |
| [`docs/`](file:///c:/HappypixV2/docs/DEPLOYMENT.md) | Engineering & Biz Docs | Markdown, OpenAPI YAML, Python/Excel models | Deployment runbook, DNS/email guide, maintenance rules, scalability plan, financial workbooks |
| `uploads/` & `scripts/` | Local Runtime / Empty | Local folder | Local fallback upload directory (`uploads/happypix`); `scripts/` is currently empty |

---

## 4. Environment Variables Audit

> [!IMPORTANT]
> In accordance with strict security rules, **no secret values, passwords, tokens, or keys are printed below**. Only variable names, locations, services, and configuration statuses observed during the read-only audit are reported.

### A. `backend/` Environment Variables (`backend/.env` & Source References)

| Variable Name | Service / Provider | Purpose | Mandatory? | Current Status (`.env`) | Account Type Needed |
|---|---|---|---|---|---|
| `MONGODB_URI` | MongoDB Atlas | Shared primary database connection (25 models) | **Yes** (fail-closed) | Configured (Atlas SRV URI) | Paid (Flex/M10+) |
| `JWT_SECRET` | Internal Auth | Signs access/refresh JWTs & derives fallback encryption key | **Yes** (fail-closed) | Configured (128 chars) | None |
| `ENCRYPTION_KEY` | Internal Crypto | Dedicated AES-256-GCM key for stored gateway secrets | Optional (falls back to `JWT_SECRET`) | **Not set** in `.env` | None |
| `RAZORPAY_KEY_ID` | Razorpay | Payment gateway API key ID | **Yes** (fail-closed) | Configured (`rzp_live_...`) | Free (MDR per txn) |
| `RAZORPAY_KEY_SECRET` | Razorpay | Payment gateway API secret | **Yes** (fail-closed) | Configured | Free (MDR per txn) |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay | Verifies HMAC-SHA256 webhook signatures | **Yes** (for webhooks) | **Missing** in `backend/.env` | Free (MDR per txn) |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary | Media cloud identifier | **Yes** (for cloud uploads) | Configured | Free (25 credits) / Paid |
| `CLOUDINARY_API_KEY` | Cloudinary | Media API key | **Yes** (for cloud uploads) | Configured | Free / Paid |
| `CLOUDINARY_API_SECRET` | Cloudinary | Media API secret & signed booth upload signatures | **Yes** (for cloud uploads) | Configured | Free / Paid |
| `SENDGRID_API_KEY` | Twilio SendGrid | Sends password reset OTPs, verification, & guest photo emails | **Yes** (auth & email) | **Dummy/Placeholder** | Paid after 60d trial |
| `EMAIL_FROM_ADDRESS` | SendGrid / SiteGround | Verified sender email (`noreply@happypix.com.au`) | **Yes** (when SendGrid active) | Configured | Domain auth |
| `CRON_SECRET` | Vercel Cron | Authorizes `/api/cron/check-expirations` (fails closed 401) | **Yes** (on Vercel) | **Missing** in `backend/.env` | Vercel Pro |
| `ALLOWED_ORIGINS` | Internal CORS | Comma-separated allowed browser origins | **Yes** (in prod) | Local dev URLs only | None |
| `WEBSITE_URL` | Internal Routing | Public website URL for `/download/:id` QR links | **Yes** | Local dev URL | None |
| `WEBSITE_INTERNAL_SECRET` | Internal S2S Auth | Protects `POST /api/downloads/internal` | Conditional | **Missing** in `backend/.env` | None |
| `GROQ_API_KEY` | Groq | LLM classification & JSON design for CRM AI templates | **Yes** (for AI templates) | Configured | Usage-based Paid |
| `GROQ_MODEL` | Groq | Configured in `.env`, though code hardcodes `openai/gpt-oss-120b` | Optional | Configured | Usage-based |
| `TOGETHER_API_KEY` | Together AI | FLUX.2-pro background/decoration image generation | **Yes** (for AI templates) | Configured | Usage-based Paid |
| `TOGETHER_IMAGE_MODEL` | Together AI | Configured in `.env`, though code hardcodes `FLUX.2-pro` | Optional | Configured | Usage-based |
| `XAI_API_KEY` | xAI | Standby Grok image generation fallback (`XAIImageProvider`) | Optional | **Not set** | Usage-based |
| `XAI_IMAGE_MODEL` | xAI | Model override (`grok-imagine-image-2.0`) | Optional | **Not set** | Usage-based |
| `REMOVE_BG_API_KEY` | remove.bg | Optional cloud background removal (local Sharp fallback exists) | Optional | **Not set** | Credit-based (legacy) |
| `WHATSAPP_API_TOKEN` | Meta WhatsApp Cloud | Bearer token for `graph.facebook.com/v17.0` photo delivery | Optional | Configured | Usage-based (INR) |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta WhatsApp Cloud | Business phone number ID for WhatsApp Cloud API | Optional | Configured | Usage-based (INR) |
| `TWILIO_ACCOUNT_SID` | Twilio | Account SID (`AC...`) for SMS photo link delivery | Optional | Configured | Usage-based (USD) |
| `TWILIO_AUTH_TOKEN` | Twilio | Auth token for Twilio REST API | Optional | Configured | Usage-based (USD) |
| `TWILIO_SENDER_ID` | Twilio | Alphanumeric sender ID (default `HAPPYPIX`) | Optional | Configured | DLT registration (IN) |
| `CASHFREE_APP_ID` | Cashfree | Alternate/fallback payment gateway App ID | Optional | **Not set** (per-org in DB) | Free (MDR per txn) |
| `CASHFREE_SECRET_KEY` | Cashfree | Cashfree webhook & API verification secret | Conditional (if Cashfree used) | **Not set** | Free (MDR per txn) |
| `CASHFREE_WEBHOOK_URL` | Cashfree | Webhook callback URL | Conditional | **Not set** | Free (MDR per txn) |
| `PLATFORM_FALLBACK_UPI` | UPI Direct | Fallback payee VPA (`payments@happypix.com.au`) | Optional | **Not set** | Bank VPA |
| `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL_DAYS` / `SESSION_TTL_MIN` | Internal Auth | Token lifetimes (`15m`, `30` days, `480` min) | Optional (defaults exist) | **Not set** | None |
| `PORT`, `NODE_ENV`, `VERCEL`, `ENABLE_DNS_OVERRIDE`, `PUBLIC_BACKEND_URL`, `BACKEND_URL` | Runtime / Vercel | Server port, environment mode, DNS SRV override, fallback URL | Runtime | `PORT` set | Vercel |
| `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` | Seed Script | Used by admin seeding scripts | Dev/Setup only | Configured | None |

### B. `website-backend/` Environment Variables (`website-backend/.env`)

| Variable Name | Service / Provider | Purpose | Mandatory? | Current Status (`.env`) | Account Type Needed |
|---|---|---|---|---|---|
| `MONGODB_URI` | MongoDB Atlas | Shared database URI (must match `backend/`) | **Yes** | Configured (Atlas SRV) | Paid (Flex/M10+) |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Razorpay | Subscription checkout order creation & verification | **Yes** | Configured (`rzp_live_...`) | Free (MDR per txn) |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay | Server-to-server subscription activation webhooks | **Yes** | Configured | Free (MDR per txn) |
| `SENDGRID_API_KEY` | Twilio SendGrid | Sends signup email verification OTPs (`/api/checkout/send-otp`) | **Yes** | **Dummy/Placeholder** | Paid after 60d trial |
| `EMAIL_FROM_ADDRESS` | SendGrid / SiteGround | Verified sender address | **Yes** | Configured | Domain auth |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | Cloudinary | Must match `backend/` for guest photo downloads | **Yes** | Configured | Free / Paid |
| `WEBSITE_INTERNAL_SECRET` | Internal Auth | Protects `POST /api/internal/downloads` | **Yes** | Configured | None |
| `WEBSITE_URL` / `CRM_URL` / `ALLOWED_ORIGINS` | Routing & CORS | Public checkout redirect, download URLs, CORS whitelist | **Yes** | Vercel URLs configured | None |
| `JWT_SECRET` | Internal Auth | Customer portal login JWT signing on website backend | **Yes** | **Missing** in `.env` | None |
| `REQUIRE_EMAIL_VERIFICATION` | Feature Flag | Toggles OTP verification enforcement | Optional | **Not set** | None |

### C. Frontend, Desktop & Mobile App Environment Variables

| App | Variable Name | Purpose | Mandatory? | Current Status (`.env`) |
|---|---|---|---|---|
| **`website/`** | `VITE_API_URL` | `website-backend` origin (`https://webapi.happypix.com.au`) | **Yes** (prod build) | Local dev URL |
| **`website/`** | `VITE_ACCOUNT_API_URL` | Main `backend` origin for `/api/account/*` deletion (`https://api.happypix.com.au`) | **Yes** (prod build) | **Missing** from `.env` & `.env.example` |
| **`website/`** | `VITE_CRM_URL` | CRM redirect after checkout (`https://crm.happypix.com.au`) | **Yes** | Local dev URL |
| **`crm/`** | `VITE_MOCK` | `false` for production API; `true` for in-browser mock | **Yes** | Configured (`false`) |
| **`crm/`** | `VITE_API_URL` | Main `backend` origin (`https://api.happypix.com.au`) | **Yes** (when `VITE_MOCK=false`) | Local dev URL |
| **`crm/`** | `VITE_WEBSITE_URL` | Public marketing site (`https://happypix.com.au`) | **Yes** | Local dev URL |
| **`crm/`** | `VITE_SUPPORT_EMAIL` | Support link (code defaults to `.com`, must be `.com.au`) | **Yes** | Configured |
| **`crm/`** | `VITE_SESSION_TTL_MIN`, `VITE_MAX_LOGIN_ATTEMPTS`, `VITE_LOG_LEVEL` | Client session hints & console log level | Optional | Configured |
| **`docs-site/`** | `VITE_DOCS_URL`, `VITE_WEBSITE_URL`, `VITE_CRM_URL`, `VITE_API_URL`, `VITE_LEADS_API_URL` | Links & API targets for field guide | **Yes** (prod build) | **No `.env` file** (only `.env.example`) |
| **`docs-site/`** | `VITE_IOS_URL`, `VITE_ANDROID_URL`, `VITE_WINDOWS_URL` | Booth installer download links (blank = "coming soon") | Optional | Commented out |
| **`docs-site/`** | `DOCS_API_TARGET`, `DOCS_LEADS_API_TARGET` | Dev-only Vite proxy targets | Dev only | `.env.example` only |
| **`electron/`** | `VITE_BOOTH_API_URL` | Main backend base URL (`https://api.happypix.com.au`) | **Yes** (prod build) | Vercel URL configured |
| **`electron/`** | `HAPPYPIX_PRINTER_NAME`, `HAPPYPIX_PRINT_SERVER_PORT`, `HAPPYPIX_CANON_IP`, `HAPPYPIX_NIKON_BRIDGE_HOST`, `HAPPYPIX_NIKON_BRIDGE_URL` | Local hardware overrides at kiosk runtime | Optional (runtime) | Runtime env only |
| **`client-app/apps/booth/`** | `BOOTH_API_URL` / `EXPO_PUBLIC_API_URL` | Main backend base URL (`react-native-config` + process env) | **Yes** | Local dev URL |
| **`client-app/apps/booth/`** | `EXPO_PUBLIC_WEBSITE_URL` | Public website URL for QR code display (`OrderSuccessScreen`) | **Yes** | Vercel URL configured |
| **`client-app/apps/booth/`** | `RAZORPAY_KEY_ID` | Public Razorpay key for `react-native-razorpay` | **Yes** | Configured (`rzp_live_...`) |
| **`client-app/apps/booth/`** | `BOOTH_DEVICE_TOKEN` | Pre-provisioned device token (blank = 6-digit pairing code mode) | Optional | Empty |

---

## 5. Third-Party Integrations

| Category | Provider | Codebase Evidence | Integration Status |
|---|---|---|---|
| **Database** | MongoDB Atlas | `backend/server.js`, `website-backend/src/server.js`, 25 Mongoose models | Active & required |
| **Media Storage & CDN** | Cloudinary (`cloudinary` v2) | `backend/utils/cloudinary.js`, `website-backend/src/cloudinary.js` (`s3.js` aliases Cloudinary) | Active & required |
| **Hosting & Serverless** | Vercel | `backend/vercel.json`, `website-backend/vercel.json`, `website/vercel.json`, `docs/DEPLOYMENT.md` | Active & required |
| **Email Hosting & Webmail** | SiteGround | `docs/DNS_AND_EMAIL.md`, `docs/DEPLOYMENT.md` (`happypix.com.au/webmail`) | Documented & required for mail |
| **Transactional Email** | Twilio SendGrid (`@sendgrid/mail`) | `backend/routes/crm/auth.js`, `backend/services/DeliveryService.js`, `website-backend/src/routes.js` | Integrated, **dummy key in `.env`** |
| **Payments (Primary)** | Razorpay (`razorpay`, `react-native-razorpay`) | `backend/routes/paymentRoutes.js`, `website-backend/src/routes.js`, `website/src/lib/api.js` | Active & required |
| **Payments (Secondary)** | Cashfree (`cashfree-pg`) | `backend/routes/paymentRoutes.js`, `backend/models/Setting.js` | Integrated (per-org/fallback) |
| **AI Text/JSON** | Groq (`openai/gpt-oss-120b`) | `backend/services/ai/PromptClassifier.js`, `TemplateGenerationService.js` | Active for CRM AI templates |
| **AI Image Gen** | Together AI (`FLUX.2-pro`) | `backend/services/ai/TogetherImageProvider.js`, `TemplateGenerationService.js` | Active for CRM AI templates |
| **AI Image Fallback** | xAI (`grok-imagine-image-2.0`) | `backend/services/ai/XAIImageProvider.js` | Implemented class, **not wired into service** |
| **Background Removal** | remove.bg API (`api.remove.bg`) | `backend/services/backgroundRemovalService.js` | Optional override; **Sharp local engine is default** |
| **SMS Delivery** | Twilio (`twilio`) | `backend/services/DeliveryService.js` | Optional guest delivery channel |
| **WhatsApp Delivery** | Meta WhatsApp Cloud API (`v17.0`) | `backend/services/DeliveryService.js` | Optional guest delivery channel |
| **App Distribution** | Google Play, Apple App Store, GitHub Releases | `client-app/apps/booth/android`, `ios`, `electron/electron-builder.json` | Android ready; iOS/Mac/Win signing pending |
| **Hardware SDKs** | Nikon Remote SDK, Canon EDSDK & CCAPI, DNP `CyStat64.dll` | `electron/resources/`, `electron/HARDWARE_SDK_REPORT.md` | Bundled in Electron; Sony is stub only |

---

## 6. Complete Subscription & Paid Services Inventory

| # | Service / Provider | Category | Requirement Level | Free Tier Viable for Prod? | Why It Is Needed |
|---|---|---|---|---|---|
| 1 | **Cloudflare Registrar (`.app` domain)** | Domain Registration | **Mandatory** | No | Registers/renews `happypix.com.au` at wholesale cost; required by all 6 apps & HTTPS/HSTS `.app` TLD. |
| 2 | **VentraIP / AU Registrar (`.com.au`)** | Domain Registration | **Mandatory** | No | Registers/renews `happypix.com.au` used for official support, legal, and `noreply@` email identity. |
| 3 | **SiteGround (StartUp)** | Email / Webmail Hosting | **Mandatory** *(per current docs)* | No | Hosts IMAP/SMTP mailboxes and `/webmail` for `happypix.com.au` as configured in `docs/DNS_AND_EMAIL.md`. |
| 4 | **Vercel (Pro)** | App & Serverless Hosting | **Mandatory** | **No** (ToS forbids commercial use) | Hosts `website`, `crm`, `backend`, `website-backend`, `booth-demo`, `docs-site` + runs Vercel Cron jobs. |
| 5 | **MongoDB Atlas** | Managed Database | **Mandatory** | **No** (M0 lacks backups, 512 MB cap) | Stores all 25 Mongoose collections (`Organization`, `User`, `Payment`, `Photo`, `DeletedRecord`, etc.). |
| 6 | **Cloudinary** | Media Storage & CDN | **Mandatory** | **Only for tiny launch** (25 credits) | Stores/optimizes booth captures, 300 DPI composites, templates, logos, and serves 24h guest downloads. |
| 7 | **Twilio SendGrid** | Transactional Email API | **Mandatory** | **No** (60-day trial only) | Delivers signup verification OTPs, password reset codes, and guest photo delivery emails. |
| 8 | **Groq API** | AI LLM Inference | **Mandatory** *(for AI feature)* | Dev free tier only (rate-limited) | Classifies CRM template prompts and generates layout/theme JSON (`openai/gpt-oss-120b`). |
| 9 | **Together AI** | AI Image Generation | **Mandatory** *(for AI feature)* | No | Generates custom event template backgrounds and decorations (`black-forest-labs/FLUX.2-pro`). |
| 10 | **Google Play Console** | Mobile Store Account | **Mandatory** *(for Play distribution)* | No ($25 one-time) | Publishes/updates `com.happypix.booth` Android tablet app (skip only if sideloading APKs manually). |
| 11 | **Apple Developer Program** | iPad & macOS Distribution | **Recommended** *(Mandatory for iPad/Mac)* | No ($99/year) | Required to sign/distribute iPad booth builds (`apps/booth/ios`) and notarize macOS Electron DMG. |
| 12 | **Microsoft Azure Artifact Signing** | Windows Code Signing | **Recommended** | No ($9.99/mo) | Signs Electron NSIS `.exe` installer so Windows SmartScreen does not block kiosk installations. |
| 13 | **Sentry** | Error Tracking & APM | **Recommended** | Free (1 user, 5k errors/mo) | **Missing today.** Captures production crashes across Express APIs, React apps, React Native, and Electron. |
| 14 | **Better Stack** | Uptime & Log Management | **Recommended** | Free (10 monitors, 3-min check) | **Missing today.** Monitors `/api/health`, cron failures, and serverless logs before customers report outages. |
| 15 | **GitHub (Free / Team)** | Source Control & CI/CD | **Optional** (Team for >1 dev) | Yes (Free: 2,000 Actions min) | Hosts private monorepo + `happypix-releases` auto-update artifacts (`electron-updater`). |
| 16 | **Razorpay** | Payment Gateway (Primary) | **Optional Fixed / Mandatory Usage** | ₹0 monthly fee | Processes SaaS subscriptions and on-booth UPI/card payments (deducts per-txn MDR only). |
| 17 | **Cashfree Payments** | Payment Gateway (Fallback) | **Optional** | ₹0 monthly fee | Alternate Indian UPI/card gateway supported per-organization in CRM settings (per-txn MDR only). |
| 18 | **Meta WhatsApp Cloud API** | Guest Photo Delivery | **Optional** | ₹0 platform fee + 1,000 free svc msgs | Sends WhatsApp photo-link templates (`happypix_share`) directly via Meta Graph API (INR per msg). |
| 19 | **Twilio Programmable SMS** | Guest Photo Delivery | **Optional** | No | Sends SMS photo links to guests; expensive in India ($0.0832/SMS) and requires DLT registration. |
| 20 | **xAI Grok Image API** | AI Image Standby | **Optional** | No | Code exists in `XAIImageProvider.js` (`grok-imagine-image-2.0`), not wired into active generation flow. |
| 21 | **Cloudflare DNS** | DNS & Edge Security | **Optional (Free)** | **Yes ($0/mo)** | Fast Anycast DNS management, DDoS mitigation, and DNSSEC for `happypix.com.au`. |

> [!NOTE]
> **Hardware SDKs (`electron/resources/`):** Nikon Remote SDK, Canon EDSDK (`CameraControl.Devices.dll`), and DNP `CyStat64.dll` carry **₹0 software subscription cost**, but require compliance with vendor developer/redistribution agreements (and Sony SDK remains an unintegrated stub). `remove.bg` API is optional and unnecessary because `backend/services/backgroundRemovalService.js` includes a zero-cost local `sharp` background-removal engine.

---

## 7. Official Pricing Comparison (INR)

All rates verified from official pricing sources on **2026-12-04** (`1 USD = ₹92.85`, `1 AUD = ₹61.20`).

| Service | Free Plan | Recommended Plan | Official Price (Orig.) | Base INR Equivalent | Effective INR (Incl. ~18% GST/FX) | Billing | Included Quota / Overage |
|---|---|---|---|---:|---:|---|---|
| **Cloudflare Registrar** (`.app`) | None | Standard Registration | $14.20 / yr | **₹1,318 / yr** | **₹1,555 / yr** | Annual | Wholesale ICANN rate + WHOIS privacy |
| **VentraIP** (`.com.au`) | None | Standard `.com.au` | A$24.95 / yr *(Yr 1 promo ~A$10.95)* | **₹1,527 / yr** *(Yr 1: ₹670)* | **₹1,802 / yr** *(Yr 1: ₹791)* | Annual | Requires valid AU eligibility (ABN/ACN) |
| **SiteGround** | None | StartUp (12-mo) | $2.99/mo Yr 1 → **$17.99/mo** renewal | **₹3,331 Yr 1** → **₹20,044/yr** | **₹3,931 Yr 1** → **₹23,652/yr** | Annual | 10 GB shared web/mail storage; unlimited mailboxes |
| **Vercel** | Hobby ($0, non-commercial) | **Pro** | $20 / seat / mo | **₹1,857 / seat / mo** | **₹2,191 / seat / mo** | Monthly | Includes $20 usage credit/seat, commercial rights, 1-min crons |
| **MongoDB Atlas** | M0 ($0, 512 MB, no backup) | **Flex** (Min) / **M10** (Rec) | Flex: $8–$30/mo<br>M10: ~$57/mo + ~$5 backup | Flex: **₹743–₹2,786/mo**<br>M10: **₹5,757/mo** | Flex: **₹877–₹3,287/mo**<br>M10: **₹6,793/mo** | Usage / Hourly | Flex: 5 GB; M10: 2 GB RAM, 10 GB SSD, PITR backups ($0.20/GB-mo) |
| **Cloudinary** | Free ($0, 25 credits) | **Plus** (Annual) | $89/mo annual ($99 monthly) | **₹8,264 / mo** *(₹9,192 monthly)* | **₹9,751 / mo** *(₹10,847 monthly)* | Annual / Monthly | 225 credits/mo (1 credit = 1 GB storage OR 1 GB bandwidth OR 1k transforms) |
| **Twilio SendGrid** | 60-day trial (100/day) | **Essentials** (50k) | $19.95 / mo | **₹1,852 / mo** | **₹2,186 / mo** | Monthly | 50,000 emails/mo; Pro starts at $89.95/mo (100k + 1 dedicated IP) |
| **Groq** | Free dev (strict RPM/TPM) | Pay-as-you-go (`gpt-oss-120b`) | $0.33/1M in · $0.71/1M out | **₹30.64/1M in · ₹65.92/1M out** | **₹36.16/1M in · ₹77.79/1M out** | Usage | Cached input $0.17/1M; ~₹0.15 per AI template prompt |
| **Together AI** | None (small signup credit) | Pay-as-you-go (`FLUX.2-pro`) | $0.03 / image (base res) | **₹2.79 / image** | **₹3.29 / image** | Usage | FLUX.2 dev ~$0.0154/img; FLUX.2 max $0.070/megapixel |
| **xAI Grok Image** *(Standby)* | None | Pay-as-you-go (`grok-imagine-image-2.0`) | $0.04–$0.08 / image | **₹3.71–₹7.43 / image** | **₹4.38–₹8.77 / image** | Usage | +$0.01/input reference image |
| **Google Play Console** | None | Standard Developer | $25 one-time | **₹2,321 one-time** | **₹2,739 one-time** | One-Time | Lifetime account; 15% fee only on Play-billed IAPs (not Razorpay) |
| **Apple Developer Program** | None | Standard Program | $99 / yr | **₹9,192 / yr** | **₹10,847 / yr** | Annual | Required for iPad App Store/Ad-Hoc & macOS notarization |
| **Azure Artifact Signing** | None | Basic Tier | $9.99 / mo | **₹928 / mo** | **₹1,095 / mo** | Monthly | 5,000 signatures/mo; overage $0.005/sig (needs paid Azure acct) |
| **Sentry** | Developer ($0, 1 user, 5k errors) | **Team** (Annual) | $26/mo annual ($29 monthly) | **₹2,414 / mo** *(₹2,693 monthly)* | **₹2,849 / mo** *(₹3,178 monthly)* | Annual / Monthly | Unlimited users, 50k errors, 5 GB logs, 5M spans, 50 replays |
| **Better Stack** | Free ($0, 10 monitors @ 3m) | Pay-as-you-go / Responder | $24/mo annual ($29 monthly) | **₹2,228 / mo** *(₹2,693 monthly)* | **₹2,629 / mo** *(₹3,178 monthly)* | Annual / Monthly | 30s checks, phone/SMS alerts, log ingestion |
| **GitHub** | Free ($0, 2k CI min) | **Team** | $4 / user / mo | **₹371 / user / mo** | **₹438 / user / mo** | Monthly | 3,000 CI min/mo, branch rules, code owners |
| **Razorpay** | ₹0 setup / ₹0 AMC | Standard PG | 2% + 18% GST on fee | **2.36% effective** | **2.36% effective** | Per Txn | T+1/T+2 settlement; 3% + GST international/Amex |
| **Cashfree Payments** | ₹0 setup / ₹0 AMC | Standard PG | ~1.95%–2.0% + 18% GST | **~2.30%–2.36% effective** | **~2.30%–2.36% effective** | Per Txn | Optional fallback/org gateway; instant settlement +0.30% + GST |
| **Meta WhatsApp Cloud** | 1,000 free service msgs/mo | Direct Cloud API (India) | Utility: **₹0.1150/msg**<br>Marketing: **₹0.8631/msg** | **₹0.1150 / ₹0.8631** | **₹0.1357 / ₹1.0185** | Usage (INR) | Billed directly in INR (no FX markup); auth ₹0.1150 |
| **Twilio SMS** | Trial credit only | Programmable SMS (India) | $0.0832 / segment | **₹7.73 / segment** | **₹9.12 / segment** | Usage | 160 GSM chars (70 Unicode); DLT required for domestic `HAPPYPIX` ID |

---

## 8. Recommended Plans and Reasons

1. **Vercel Pro (1–3 seats — Mandatory):**
   - *Why suitable:* Hosts all 6 web/API projects (`website`, `crm`, `backend`, `website-backend`, `booth-demo`, `docs-site`) with zero DevOps overhead.
   - *Free plan limit:* Vercel Hobby explicitly prohibits commercial SaaS/revenue applications and restricts cron jobs to once daily (`0 0 * * *`).
   - *Upgrade path:* Start with 1 Pro seat (**₹1,857/mo**) and add seats ($20/seat) only for developers who need commit-deploy permissions (viewers are free).

2. **MongoDB Atlas M10 Dedicated (Recommended) vs. Atlas Flex (Minimum):**
   - *Why suitable:* `backend` and `website-backend` share 25 Mongoose collections, including financial records (`Payment`, `Subscription`) and legal/deletion archives (`DeletedRecord`).
   - *Free plan limit:* M0 ($0) caps storage at 512 MB, shares noisy CPU, and **provides zero automated backups**.
   - *Why M10:* Dedicated 2 GB RAM, 10 GB SSD, and continuous Point-in-Time Recovery (PITR) backups ensure a bad migration or accidental deletion never destroys customer data. Easily scales to M20/M30 with zero downtime before wedding-season peaks.

3. **Cloudinary Plus (Recommended) vs. Free (Minimum Launch Only):**
   - *Why suitable:* Every booth session averages **7.35 MB** (4.5 photos + 1 composite) and 35% of guests download ~3.4 MB.
   - *Free plan limit:* 25 monthly credits (~25 GB combined storage + bandwidth + 25k transformations). Even 500–1,000 events will breach 25 credits permanently because **storage accumulates every month**.
   - *Why Plus:* 225 monthly credits (**₹8,264/mo** annual) accommodates early commercial traction and adds external S3 backup export and multi-user admin controls. *(Long-term CTO recommendation: implement retention rules & S3+CloudFront before Stage 1 scale).*

4. **Twilio SendGrid Essentials (Mandatory after 60-day trial):**
   - *Why suitable:* Handles signup email verification OTPs, CRM password resets, and email photo delivery.
   - *Free plan limit:* SendGrid retired its permanent free plan; the 60-day trial (100 emails/day) hard-stops after 2 months.
   - *Why Essentials:* 50,000 emails/month for **₹1,852/mo** covers thousands of orgs and guests without paying for Pro's dedicated IP ($89.95/mo) until volume exceeds 50k–100k emails/month.

5. **Azure Artifact Signing Basic (Recommended for Electron Windows):**
   - *Why suitable:* Costs **₹928/mo** vs. ₹25,000–₹75,000/year for traditional EV USB-token certificates, integrates cleanly into GitHub Actions, and removes "Unknown Publisher" SmartScreen friction on venue Windows kiosks.

6. **Sentry Team + Better Stack Free (Recommended):**
   - *Why suitable:* Sentry Developer Free only permits 1 user and 5,000 errors/mo; Sentry Team (**₹2,414/mo** annual) covers unlimited team members, 50,000 errors, and release tracking across all 6+ apps. Pair with Better Stack Free (10 uptime monitors at 3-min checks) initially.

---

## 9. One-Time Purchase Requirements

| Item | Provider | Purpose | Base INR | Incl. ~18% GST/FX | Priority |
|---|---|---|---:|---:|---|
| `happypix.com.au` Domain (Year 1) | Cloudflare Registrar | Primary domain for website, CRM, APIs, docs, demo | ₹1,318 | ₹1,555 | **Critical** |
| `happypix.com.au` Domain (Year 1 Promo) | VentraIP (AU) | Mail & brand domain (`noreply@`, `support@`) | ₹670 *(Std: ₹1,527)* | ₹791 | **Critical** |
| Google Play Console Account | Google | Publish/manage Android booth APK/AAB (`com.happypix.booth`) | ₹2,321 | ₹2,739 | **High** *(skip if sideloading)* |
| **Total One-Time Setup** | | | **₹4,309** | **₹5,085** | |

---

## 10. Monthly Subscription Requirements

*(Showing **Recommended Production** monthly fixed commitments; Minimum and Growth tiers are detailed in Sections 13–15.)*

| Service | Plan | Billing Cycle | Base INR / mo | Incl. ~18% GST/FX | Priority |
|---|---|---|---:|---:|---|
| **Vercel** | Pro (1 seat) | Monthly | ₹1,857 | ₹2,191 | **Critical** |
| **MongoDB Atlas** | M10 Dedicated + Backups | Hourly (~730h/mo) | ₹5,757 | ₹6,793 | **Critical** |
| **Cloudinary** | Plus (225 credits) | Annual-equiv. / Monthly | ₹8,264 *(₹9,192 monthly)* | ₹9,751 | **Critical** |
| **Twilio SendGrid** | Essentials (50k emails) | Monthly | ₹1,852 | ₹2,186 | **Critical** *(after 60d trial)* |
| **Azure Artifact Signing** | Basic (5,000 sigs/mo) | Monthly | ₹928 | ₹1,095 | **Recommended** |
| **Sentry** | Team (50k errors) | Annual-equiv. / Monthly | ₹2,414 *(₹2,693 monthly)* | ₹2,849 | **Recommended** |
| **GitHub** | Team (2 seats) | Monthly | ₹743 | ₹877 | **Optional / Rec.** |
| **Better Stack** | Free (10 monitors) | Free | ₹0 | ₹0 | **Recommended** |
| **Total Fixed Monthly (Recommended)** | | | **₹21,815 / mo** | **₹25,742 / mo** | |

---

## 11. Annual Subscription Requirements

| Service | Plan | Purpose | Yr 1 Base INR | Yr 2+ Base INR | Incl. ~18% GST/FX (Yr 2+) | Priority |
|---|---|---|---:|---:|---:|---|
| **SiteGround** | StartUp (12-mo) | `happypix.com.au` webmail & IMAP/SMTP mailboxes | ₹3,331 | ₹20,044 | ₹23,652 | **Critical** *(unless migrated)* |
| **Apple Developer Program** | Standard | iPad App Store/Ad-Hoc + macOS DMG notarization | ₹9,192 | ₹9,192 | ₹10,847 | **Recommended** *(Mandatory for iPad/Mac)* |
| **Domain Renewals** (`.app` + `.com.au`) | Annual Renewal | Renewals starting Year 2 (Year 1 in One-Time) | ₹0 *(in Yr 1)* | ₹2,845 | ₹3,357 | **Critical** |
| **Total Annual Subscriptions** | | | **₹12,523 / yr** | **₹32,081 / yr** | **₹37,856 / yr** | |

> [!TIP]
> **Avoid Double-Counting:** Cloudinary Plus (₹8,264/mo) and Sentry Team (₹2,414/mo) shown in Section 10 use annualized monthly pricing. They are counted **only** in Monthly Recurring Costs above, not repeated in Annual Subscriptions.

---

## 12. Usage-Based Cost Breakdown

| Resource / API | Pricing Formula | Unit Cost (Orig.) | Unit Cost (Base INR) | Scaling Driver |
|---|---|---|---|---|
| **Cloudinary Storage + Bandwidth + Transforms** | 1 credit = 1 GB stored OR 1 GB egress OR 1,000 transforms | ~$0.40–$0.44/credit overage (Plus/Adv) | ~₹37–₹41 per GB/credit | ~7.35 MB stored per booth session + ~1.19 MB egress/session (at 35% QR download rate) |
| **Groq AI (`gpt-oss-120b`)** | Per 1M input/output tokens | $0.33/1M in, $0.71/1M out | ₹30.64/1M in, ₹65.92/1M out | ~2k input + 1k output tokens/gen = **~₹0.13/template** |
| **Together AI (`FLUX.2-pro`)** | Per generated image | $0.03 / image (base res) | **₹2.79 / image** | 1–2 assets per AI template = **~₹2.79–₹5.57/template** |
| **Meta WhatsApp Cloud API** | Per delivered India message | ₹0.1150 (Utility/Auth)<br>₹0.8631 (Marketing) | **₹0.1150 / msg** *(+18% GST)* | Guest WhatsApp photo delivery; 1,000 free service replies/mo |
| **Twilio SMS (India)** | Per 160-char GSM segment | $0.0832 / segment | **₹7.73 / segment** | Guest SMS photo delivery (70 chars if emojis used = 2× cost) |
| **Razorpay / Cashfree PG** | % of Gross Merchandise Value | 2.0% + 18% GST on fee | **2.36% deducted from payout** | SaaS subscription checkouts & on-booth guest payments (paid by revenue) |
| **MongoDB Atlas Backups** | Snapshot storage beyond cluster size | ~$0.20 / GB / month | **~₹18.57 / GB / month** | Growth of `photos`, `payments`, `auditlogs`, `deletedrecords` |
| **Vercel Bandwidth / Functions** | Pooled above $20/seat credit | ~$0.60/1M invocations; ~$0.15/GB | ~₹55.71/1M inv · ~₹13.93/GB | Booth 2-min heartbeats + API requests + website assets |

---

## 13. Minimum Production Budget

**Target Profile:** Lean commercial launch (1 founder/developer, Android APK via Play Store + unsigned Windows Electron, low initial traffic < 1,000 sessions/month, 150 AI templates/month, 500 WhatsApp + 50 SMS deliveries/month).

| Cost Category | Line Item | Base INR | Incl. ~18% GST/FX |
|---|---|---:|---:|
| **One-Time Setup** | `.app` domain (₹1,318) + `.com.au` promo (₹670) + Google Play (₹2,321) | ₹4,309 | ₹5,085 |
| **Annual (Year 1)** | SiteGround StartUp Year 1 promo (12 mo) | ₹3,331 | ₹3,931 |
| **Monthly Fixed** | Vercel Pro 1 seat (₹1,857) + Atlas Flex ~mid (₹1,393) + SendGrid Essentials (₹1,852) + Cloudinary Free (₹0) + Sentry/BetterStack Free (₹0) | ₹5,102/mo | ₹6,020/mo |
| **Monthly Variable** | AI (~₹350) + WhatsApp 500 msgs (₹58) + Twilio SMS 50 msgs (₹386) | ₹800/mo | ₹944/mo |
| **Monthly Subtotal (Steady-State)** | | **₹5,902 / mo** | **₹6,964 / mo** |
| **Estimated First-Year Total** *(credits 60-day SendGrid free trial: -₹3,704 base)* | | **₹74,760** | **₹88,217** |

> [!WARNING]
> **Minimum Budget Risks:** Atlas Flex has limited performance for heavy gallery aggregations; Cloudinary Free (25 credits) will require upgrading once cumulative stored photos + monthly downloads cross ~25 GB; unsigned Electron `.exe` installers will trigger Windows SmartScreen warnings; iPad builds cannot be distributed without Apple Developer ($99/yr).

---

## 14. Recommended Production Budget

**Target Profile:** Production-ready multi-tenant launch (2 developers, automated DB PITR backups, 225 GB-class media quota, signed Windows & Apple iPad/macOS builds, full error tracking, ~500 AI templates/mo, 3,000 WhatsApp + 200 SMS/mo).

| Cost Category | Line Item | Base INR | Incl. ~18% GST/FX |
|---|---|---:|---:|
| **One-Time Setup** | `.app` domain (₹1,318) + `.com.au` promo (₹670) + Google Play (₹2,321) | ₹4,309 | ₹5,085 |
| **Annual (Year 1)** | Apple Developer Program (₹9,192) + SiteGround StartUp Yr 1 (₹3,331) | ₹12,523 | ₹14,777 |
| **Monthly Fixed** | Vercel Pro 1 seat (₹1,857) + Atlas M10 + backups (₹5,757) + Cloudinary Plus annual (₹8,264) + SendGrid Essentials (₹1,852) + Azure Artifact Signing (₹928) + Sentry Team annual (₹2,414) + GitHub Team 2 seats (₹743) + Better Stack Free (₹0) | ₹21,815/mo | ₹25,742/mo |
| **Monthly Variable** | AI ~500 gens (₹1,486) + WhatsApp 3k msgs (₹345) + Twilio SMS 200 msgs (₹1,545) | ₹3,376/mo | ₹3,983/mo |
| **Monthly Subtotal** | | **₹25,191 / mo** | **₹29,725 / mo** |
| **Estimated First-Year Total** | | **₹3,19,124** | **₹3,76,566** |

*(Note: Year 2 annual renewals rise by ~₹19,558 base due to SiteGround renewal at ₹20,044/yr and domain renewals of ₹2,845/yr unless email is migrated off SiteGround.)*

---

## 15. Growth-Ready Production Budget

**Target Profile:** Indian wedding-season peak & scale ramp (~500–2,000 active organizations, ~3,000 AI templates/mo, 25,000 WhatsApp + 2,000 SMS/mo, multi-seat engineering team, high DB IOPS).

| Cost Category | Line Item | Base INR | Incl. ~18% GST/FX |
|---|---|---:|---:|
| **One-Time Setup** | Initial domain + Play Console setup | ₹4,309 | ₹5,085 |
| **Annual (Year 1 / Yr 2+)** | Apple Developer + SiteGround *(Yr 1: ₹12,523; Yr 2+ incl. renewals: ₹32,081)* | ₹12,523 *(Yr 1)* | ₹14,777 *(Yr 1)* |
| **Monthly Fixed** | Vercel Pro 3 seats + usage (₹9,285) + Atlas M30 + backups (₹37,604) + Cloudinary Advanced annual (₹20,798) + SendGrid Pro 100k + Dedicated IP (₹8,352) + Azure Artifact Signing (₹928) + Sentry Team + overage (₹3,714) + Better Stack Pay-as-you-go (₹2,693) + GitHub Team 4 seats (₹1,486) | ₹84,860/mo | ₹1,00,135/mo |
| **Monthly Variable** | AI ~3k gens (₹8,914) + WhatsApp 25k msgs (₹2,875) + Twilio SMS 2k msgs (₹15,450) | ₹27,239/mo | ₹32,142/mo |
| **Monthly Subtotal** | | **₹1,12,099 / mo** | **₹1,32,277 / mo** |
| **Estimated First-Year Total** | | **₹13,62,020** | **₹16,07,184** |

> [!TIP]
> **Immediate Growth Optimization:** Switching Indian SMS from Twilio ($0.0832 ≈ ₹7.73/SMS) to a domestic Indian DLT SMS provider (e.g., MSG91/Kaleyra at ~₹0.15–₹0.25/SMS) cuts the 2,000-SMS line from **₹15,450/mo to ~₹450/mo** — saving **₹15,000/mo** immediately.

---

## 16. Domain and Deployment Architecture

### Deployment Mapping (`docs/DEPLOYMENT.md` & `docs/DNS_AND_EMAIL.md`)

| Application / Service | Repo Path | Hosting Provider | Production Domain / Target | Purpose |
|---|---|---|---|---|
| **Public Website** | `website/` | Vercel (Static + Edge CDN) | `happypix.com.au` & `www.happypix.com.au` | Marketing, checkout, `/download/:id`, `/account/delete` |
| **CRM Console** | `crm/` | Vercel (Static + Edge CDN) | `crm.happypix.com.au` | 5-role SaaS operator & platform owner dashboard |
| **Main Backend API** | `backend/` | Vercel Serverless (Node 20/22) | `api.happypix.com.au` | Auth, tenancy, booth API, AI, payments, daily cron |
| **Website Backend API** | `website-backend/` | Vercel Serverless (Node 20/22) | `webapi.happypix.com.au` | Public plans, checkout, webhooks, guest downloads, leads |
| **Interactive Booth Demo** | `booth-demo/` | Vercel (Static) | `demo.happypix.com.au` | Public interactive booth simulator |
| **Operator Docs Site** | `docs-site/` | Vercel (Static) | `docs.happypix.com.au` | Hardware setup & operator field guide |
| **Webmail & Mailboxes** | — | SiteGround | `happypix.com.au` (`/webmail`, MX, IMAP/SMTP) | `hello@`, `support@`, `noreply@`, `info@`, `help@` |
| **Android Booth App** | `client-app/apps/booth/` | Google Play Console / APK | `com.happypix.booth` | Android 13+ tablet kiosk (USB PTP, CCAPI, IPP, Razorpay) |
| **iPad Booth App** | `client-app/apps/booth/ios/` | Apple App Store / Ad-Hoc | `com.happypix.booth` | iPadOS 15.1+ kiosk (needs signing & print-bridge test) |
| **Desktop Booth Kiosk** | `electron/` | GitHub Releases (`happypix-releases`) | Auto-update via `electron-updater` | Windows NSIS `.exe` / macOS `.dmg` / Linux AppImage |

### Infrastructure & Communication Rules

- **Shared Database & Storage:** `backend` and `website-backend` **must** share the identical `MONGODB_URI` (Atlas Network Access `0.0.0.0/0` for Vercel serverless egress) and identical `CLOUDINARY_*` credentials.
- **Critical Domain Separation:** Never attach `happypix.com.au` to Vercel, or `/webmail` breaks immediately. Keep all web/API apps on `*.happypix.com.au` and mail on `happypix.com.au`.
- **Required Production Env Vars Per Project:**
  - `website`: `VITE_API_URL=https://webapi.happypix.com.au`, `VITE_ACCOUNT_API_URL=https://api.happypix.com.au`, `VITE_CRM_URL=https://crm.happypix.com.au`
  - `crm`: `VITE_MOCK=false`, `VITE_API_URL=https://api.happypix.com.au`, `VITE_WEBSITE_URL=https://happypix.com.au`, `VITE_SUPPORT_EMAIL=support@happypix.com.au`
  - `backend`: All 15+ production secrets including `CRON_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `ALLOWED_ORIGINS`, `SENDGRID_API_KEY` (live), `MONGODB_URI`, `CLOUDINARY_*`, `GROQ_API_KEY`, `TOGETHER_API_KEY`.
  - `website-backend`: `MONGODB_URI`, `RAZORPAY_*`, `RAZORPAY_WEBHOOK_SECRET`, `JWT_SECRET`, `WEBSITE_INTERNAL_SECRET`, `SENDGRID_API_KEY`, `CLOUDINARY_*`, `WEBSITE_URL`, `CRM_URL`.

---

## 17. Security and Production Requirements

1. **Email Authentication (SPF, DKIM, DMARC):** Configure SPF (`include:sendgrid.net` merged into the single TXT record), SendGrid DKIM using selector `hp` or `s1` (avoid `sg`), and DMARC (`p=none` → `p=quarantine`).
2. **Webhook Signature Verification:** Set `RAZORPAY_WEBHOOK_SECRET` on **both** `backend` and `website-backend` (and `CASHFREE_SECRET_KEY` if Cashfree is enabled) so payment activations cannot be spoofed or missed on browser close.
3. **Encryption & Secrets Hygiene:** Set an explicit `ENCRYPTION_KEY` in `backend` separate from `JWT_SECRET`. Remove hardcoded keystore passwords from `client-app/apps/booth/android/gradle.properties` and rotate the upload keystore or move credentials to CI/local `~/.gradle/gradle.properties`.
4. **Preview Deployment Protection:** Enable Vercel Deployment Protection on preview branches so unverified PR previews do not mutate the production MongoDB database (especially via `/account/delete`).
5. **Database Backups & Retention:** Enable Atlas Continuous Backups (PITR) on M10+ to protect `DeletedRecord` and financial audit trails, and enforce storage lifecycle/retention policies per subscription plan.

---

## 18. Missing Configurations and Risks

| Severity | Issue Verified in Codebase | Potential Production Impact | Recommended Solution |
|---|---|---|---|
| **Critical** | `SENDGRID_API_KEY` is a **dummy placeholder** in both `backend/.env` and `website-backend/.env` | Password reset OTPs fail silently; website signup email verification fails (`Email service is not configured`). | Subscribe to SendGrid (60-day trial → Essentials ₹1,852/mo), authenticate `happypix.com.au`, and deploy live API key. |
| **Critical** | `CRON_SECRET` is **missing** in `backend/.env` | Vercel Cron hits `/api/cron/check-expirations` and gets `401 Unauthorized`; trial expirations and 7-day account deletions never run. | Generate a 32-byte random hex `CRON_SECRET` and set it in Vercel `backend` env vars. |
| **Critical** | `RAZORPAY_WEBHOOK_SECRET` missing in `backend/.env`; `JWT_SECRET` missing in `website-backend/.env` | Booth payment webhooks fail verification; customer portal logins on `website-backend` fail. | Configure live webhook secrets in both backends and set matching `JWT_SECRET` in `website-backend`. |
| **Critical** | Plaintext Android keystore passwords committed in [`gradle.properties`](file:///c:/HappypixV2/client-app/apps/booth/android/gradle.properties#L27-L30) | Anyone with repo access can sign malicious updates impersonating `com.happypix.booth`. | Remove credentials from git, inject via CI secrets or local environment, and rotate signing key if exposed externally. |
| **High** | `crm/`, `docs-site/`, and `booth-demo/` are **missing `vercel.json` SPA rewrites** | Refreshing any deep link (e.g. `crm.happypix.com.au/events/123`) returns a **404** in production. | Add `vercel.json` with `/((?!api/).*)` → `/index.html` rewrite to all 3 Vite apps before launch. |
| **High** | Zero error tracking (Sentry) or uptime alerting in code | Silent production failures (500s, failed cron, Cloudinary fallback to ephemeral `/tmp` disk on Vercel) go undetected. | Integrate `@sentry/node` + `@sentry/react` + Better Stack monitors on `/api/health` and `/api/plans`. |
| **High** | No Windows/macOS code signing in [`electron-builder.json`](file:///c:/HappypixV2/electron/electron-builder.json) | Windows SmartScreen blocks kiosk installers; macOS Gatekeeper blocks unsigned `.dmg`. | Configure Azure Artifact Signing (Windows) and Apple Developer notarization (macOS). |
| **High** | `VITE_ACCOUNT_API_URL` missing from `website/.env` & `.env.example` | Without it, production relies on hardcoded fallback `https://api.happypix.com.au` or breaks on staging/custom domains. | Document and explicitly set `VITE_ACCOUNT_API_URL` in Vercel `website` project. |
| **Medium** | `PromptClassifier.js` & `TogetherImageProvider.js` hardcode model names instead of reading `GROQ_MODEL` / `TOGETHER_IMAGE_MODEL` | Changing model env vars in `.env` has no effect without a code edit and redeploy. | Read `process.env.GROQ_MODEL` and `process.env.TOGETHER_IMAGE_MODEL` with current values as defaults. |
| **Medium** | No CI/CD workflows (`.github/workflows` absent) + `electron` auto-updater targets `happy-pix/happypix-releases` | Manual builds increase release errors; desktop auto-updates will fail until `happy-pix/happypix-releases` repo is created and releases are published. | Add GitHub Actions workflows for tests (`backend`, `website`, `docs-site`, `electron verify`) and release publishing to `happy-pix/happypix-releases`. |
| **Medium** | Twilio SMS uses US-priced international routing ($0.0832 ≈ ₹7.73/SMS) without Indian DLT template checks | Uncontrolled SMS sharing at events burns ~₹7.73 per guest share and risks DLT blocking in India. | Add per-org SMS quotas or migrate Indian SMS to a DLT-compliant Indian gateway (MSG91/Kaleyra). |
| **Medium** | `SCALABILITY_PLAN.md` models AWS S3 while codebase uses Cloudinary | Financial projections underestimate media storage costs (Cloudinary credits cost more per GB than raw S3). | Plan Cloudinary → S3/R2 + CloudFront migration before exceeding ~500 GB–1 TB stored media. |
| **Low** | Local `backend/.env`, `crm/.env`, `website/.env`, `client-app/apps/booth/.env` contain `localhost` URLs alongside `rzp_live_` keys | Risk of accidental live charges during local dev testing. | Use `rzp_test_` keys in local `.env` files and reserve `rzp_live_` strictly for Vercel production env vars. |

---

## 19. Purchase Priority Checklist

### Phase A — Buy Immediately Before Production Launch
- [ ] **1. `happypix.com.au` Domain** (Cloudflare Registrar — ₹1,318/yr base) + configure DNS records (`@`, `www`, `crm`, `api`, `webapi`, `demo`, `docs`).
- [ ] **2. `happypix.com.au` Domain + SiteGround StartUp** (VentraIP ~₹670 Yr 1 + SiteGround ₹3,331 Yr 1) + create `hello@`, `support@`, `noreply@` mailboxes.
- [ ] **3. Vercel Pro Plan** (1 seat minimum — ₹1,857/mo) + deploy all 6 projects with production env vars & `CRON_SECRET`.
- [ ] **4. MongoDB Atlas** (Minimum: Flex ~₹1,393/mo; Recommended: M10 + backups ₹5,757/mo) + set `0.0.0.0/0` network access.
- [ ] **5. Twilio SendGrid** (60-day free trial → Essentials ₹1,852/mo) + verify DKIM/SPF on `happypix.com.au`.
- [ ] **6. Groq & Together AI Pre-paid Credits** (~₹1,500–₹2,500 initial top-up + set monthly spend caps).
- [ ] **7. Razorpay Live KYC & Webhook Secret** (₹0 fixed fee) — ensure `RAZORPAY_WEBHOOK_SECRET` is active on both backends.

### Phase B — Buy Before Public App & Desktop Distribution
- [ ] **8. Cloudinary Plus Plan** (₹8,264/mo annual) once Free 25 credits approach 80% utilization.
- [ ] **9. Google Play Console** (₹2,321 one-time) to distribute `com.happypix.booth` Android tablet app.
- [ ] **10. Sentry Team + Better Stack Free** (₹2,414/mo + ₹0) for production crash & uptime visibility.
- [ ] **11. Azure Artifact Signing Basic** (₹928/mo) for Electron Windows kiosk installer signing.
- [ ] **12. Apple Developer Program** (₹9,192/yr) when ready to ship iPad (`client-app/apps/booth/ios`) and signed macOS Electron DMG.

### Phase C — Enable Only If Needed
- [ ] **13. Meta WhatsApp Cloud API** (₹0.115/utility msg) — create & approve `happypix_share` template in Meta Business Manager.
- [ ] **14. Twilio SMS / Indian DLT SMS** & **Cashfree PG** (₹0 fixed fee) — enable only if operators require SMS delivery or Cashfree fallback.
- [ ] **15. GitHub Team** (₹371/user/mo) — upgrade when scaling past 1 core developer or needing branch protection on private repos.

---

## 20. Final CTO Recommendations

1. **Launch on the Recommended Tier (₹25,191/mo base | ₹29,725/mo incl. GST/FX), not Minimum:** At ₹1,150/org/month blended ARPU (per `SCALABILITY_PLAN.md`), **just 26 paying photo-booth organizations cover 100% of the Recommended Production infrastructure bill** — including dedicated MongoDB M10 backups, Cloudinary Plus, Apple & Windows code signing, SendGrid, and Sentry.
2. **Fix the 4 Launch Blockers Before Any Paid Traffic:** Configure a real `SENDGRID_API_KEY`, set `CRON_SECRET` and `RAZORPAY_WEBHOOK_SECRET` in `backend`, add `vercel.json` SPA rewrites to `crm/`, `docs-site/`, and `booth-demo/`, and strip plaintext keystore passwords from `gradle.properties`.
3. **Control the Two Biggest Variable Cost Bombs:**
   - **Media Storage:** Cloudinary charges ~₹37–₹41/GB/month (1 credit = 1 GB). That works great up to ~200 GB, but at 10+ TB (`SCALABILITY_PLAN.md` Stage 1), Cloudinary would cost lakhs/month. Schedule a Q2 engineering sprint to move raw/archived event photos to **AWS S3 / Cloudflare R2 + CloudFront** with 30-day → Infrequent Access → Glacier lifecycle rules, keeping Cloudinary only for active UI transformations or thumbnails.
   - **SMS in India:** Never turn on Twilio SMS ($0.0832/SMS ≈ ₹7.73) at scale; swap `SMSProvider` in `DeliveryService.js` to an Indian DLT provider (~₹0.20/SMS) or steer guests to QR + WhatsApp (₹0.115/msg).
4. **Re-Evaluate SiteGround Before Year 2 Renewal:** Keeping SiteGround solely for `happypix.com.au` webmail jumps from ₹3,331 in Year 1 to **₹20,044/year** in Year 2. Before renewal, evaluate migrating mailboxes to **Zoho Mail** or **Google Workspace** to cut mail hosting costs by 60–80% while keeping `happypix.com.au` clean.
5. **Confirm Local Dev Key Hygiene:** `backend/.env`, `website-backend/.env`, and `client-app/apps/booth/.env` currently hold `rzp_live_` keys alongside `localhost` URLs. Move `rzp_live_` strictly into Vercel production secrets and use `rzp_test_` locally.

---

## 21. Official Pricing Sources and References

All pricing verified on **2026-12-04**:

- **USD/INR & AUD/INR Exchange Rates:** XE Currency Converter (https://www.xe.com/currencyconverter/) & Wise (https://wise.com/gb/currency-converter/)
- **Vercel Pricing & Cron Limits:** https://vercel.com/pricing · https://vercel.com/docs/cron-jobs/usage-and-pricing
- **MongoDB Atlas Pricing:** https://www.mongodb.com/pricing
- **Cloudinary Pricing & Credits:** https://cloudinary.com/pricing
- **Twilio SendGrid Email API Pricing:** https://sendgrid.com/en-us/pricing
- **Twilio SMS India Pricing:** https://www.twilio.com/en-us/sms/pricing/in
- **Meta WhatsApp Business Platform Pricing (India):** https://business.whatsapp.com/products/platform-pricing
- **Razorpay Pricing (India):** https://razorpay.com/pricing/
- **Cashfree Payments Pricing (India):** https://www.cashfree.com/pricing/
- **Groq API Pricing:** https://groq.com/pricing/
- **Together AI Pricing:** https://www.together.ai/pricing
- **xAI API & Models:** https://docs.x.ai/docs/models
- **Cloudflare Registrar Pricing:** https://www.cloudflare.com/products/registrar/
- **VentraIP `.com.au` Pricing:** https://ventraip.com.au/domain-names/
- **SiteGround Hosting Pricing:** https://www.siteground.com/web-hosting.htm
- **Google Play Console Registration:** https://support.google.com/googleplay/android-developer/answer/6112435
- **Apple Developer Program:** https://developer.apple.com/programs/
- **Microsoft Azure Artifact Signing Pricing:** https://azure.microsoft.com/en-us/pricing/details/artifact-signing/
- **Sentry Pricing:** https://sentry.io/pricing/
- **Better Stack Pricing:** https://betterstack.com/pricing
- **GitHub Pricing:** https://github.com/pricing
