// Talks to website-backend (its own service, same database as the CRM).
// Base: VITE_API_URL, or '' in dev where vite proxies /api → :5001.
// No demo fallback: if the backend is unreachable, callers show a real
// error/empty state instead of pretending plans or payments exist.

const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.PROD ? 'https://weburl.happypix.com.au' : '')).replace(/\/+$/, '')
export const CRM_URL = import.meta.env.VITE_CRM_URL || 'https://crm.happypix.com.au'

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}/api${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  })
  let data = null
  try { data = await res.json() } catch { data = null }
  if (!res.ok) {
    const error = new Error((data && data.error) || `Request failed (${res.status})`)
    error.status = res.status
    error.code = data && data.code
    throw error
  }
  return data
}

/** Live plans + add-ons (with CRM discount campaigns). Throws when the
 *  backend is unreachable or returns no catalogue — the UI shows an
 *  honest loading/retry state rather than a fabricated demo catalogue. */
export async function fetchPlans() {
  const data = await request('/plans')
  if (!data.plans || !data.plans.length) {
    throw new Error('No plans are available right now.')
  }
  return { plans: data.plans, addons: data.addons || [], demo: false }
}

/** Formats a rupee amount (₹ is the only pricing currency). */
export function money(amount) {
  if (amount == null || isNaN(amount)) return '—'
  return inr(amount)
}

export function createOrder(body) {
  return request('/checkout/order', { method: 'POST', body: JSON.stringify(body) })
}

export function sendCheckoutOtp(email) {
  return request('/checkout/send-otp', { method: 'POST', body: JSON.stringify({ email }) })
}

export function verifyCheckoutOtp({ email, code }) {
  return request('/checkout/verify-otp', { method: 'POST', body: JSON.stringify({ email, code }) })
}

export function verifyPayment(body) {
  return request('/checkout/verify', { method: 'POST', body: JSON.stringify(body) })
}

// ─── Customer Website Authentication & Profile ──────────────
export function loginCustomer({ email, password }) {
  return request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
}

export function fetchCustomerMe(token) {
  return request('/auth/me', { headers: { Authorization: `Bearer ${token}` } })
}

export function updateCustomerProfile(token, data) {
  return request('/auth/profile', { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(data) })
}

export function changeCustomerPassword(token, { currentPassword, newPassword }) {
  return request('/auth/password', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ currentPassword, newPassword }) })
}

export function requestCustomerPasswordReset(email) {
  return request('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) })
}

export function confirmCustomerPasswordReset({ email, code, newPassword }) {
  return request('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email, code, newPassword }) })
}

export function fetchDownload(id) {
  return request(`/downloads/${encodeURIComponent(id)}`)
}

export function downloadFileUrl(id, kind) {
  return `${API_BASE}/api/downloads/${encodeURIComponent(id)}/file/${kind}`
}

export function sendLead(body) {
  return request('/leads', { method: 'POST', body: JSON.stringify(body) })
}

export function inr(n) {
  if (n == null || isNaN(n)) return '—'
  return '₹' + Number(n).toLocaleString('en-IN')
}

/** Loads Razorpay Checkout (same gateway the platform already uses). */
export function loadRazorpay() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve(window.Razorpay)
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => resolve(window.Razorpay)
    script.onerror = () => reject(new Error('Could not load the payment window. Check your connection and try again.'))
    document.body.appendChild(script)
  })
}

/* ─── Account deletion ───────────────────────────────────────────────
 * These talk to the MAIN backend (not website-backend), which is the
 * service that owns accounts. See VITE_ACCOUNT_API_URL.
 */
// Production calls the API origin directly; in dev the /account-api proxy
// in vite.config.js forwards to the main backend on :5000.
const ACCOUNT_BASE = (
  import.meta.env.VITE_ACCOUNT_API_URL || (import.meta.env.PROD ? 'https://api.happypix.com.au' : '/account-api')
).replace(/\/+$/, '')

async function accountRequest(path, options = {}) {
  const res = await fetch(`${ACCOUNT_BASE}/api/account${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  })
  let data = null
  try { data = await res.json() } catch { data = null }
  if (!res.ok) {
    const error = new Error((data && data.error) || `Request failed (${res.status})`)
    error.status = res.status
    error.code = data && data.code
    throw error
  }
  return data
}

/** The grace period and the exact wording the page must show. */
export function fetchDeletionPolicy() {
  return accountRequest('/policy')
}

/** Public status lookup by organization email. */
export function fetchDeletionStatus(email) {
  return accountRequest(`/status?email=${encodeURIComponent(email)}`)
}

/** Schedules deletion. `confirm` must be the literal string DELETE. */
export function requestAccountDeletion(body) {
  return accountRequest('/request', { method: 'POST', body: JSON.stringify(body) })
}

/** Cancels a pending deletion from the public page. */
export function cancelAccountDeletion(body) {
  return accountRequest('/cancel', { method: 'POST', body: JSON.stringify(body) })
}
