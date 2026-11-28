/** Only server authentication failures invalidate pairing. Offline/5xx failures retain it. */
export function pairingFailure(reason: unknown): 'deleted' | 'revoked' | null {
  if (!reason || typeof reason !== 'object') return null
  const { status, code } = reason as { status?: number; code?: string | null }
  const normalized = typeof code === 'string' ? code.toLowerCase() : ''
  if (status === 410 || normalized === 'device_deleted') return 'deleted'
  if (status === 401 || status === 403 || ['device_blocked', 'unpaired', 'banned', 'suspended'].includes(normalized)) return 'revoked'
  return null
}
