import { describe, expect, it } from 'vitest'
import { pairingFailure } from './pairing'

describe('pairing failure classification', () => {
  it.each([
    [{ status: 410, code: 'device_deleted' }, 'deleted'],
    [{ code: 'DEVICE_DELETED' }, 'deleted'],
    [{ status: 401 }, 'revoked'],
    [{ status: 403 }, 'revoked'],
    [{ code: 'device_blocked' }, 'revoked'],
    [{ status: 500 }, null],
    [new TypeError('Failed to fetch'), null],
    [null, null],
    [new Error('invalid network response'), null],
  ])('classifies %j without mistaking network errors for deletion', (reason, expected) => {
    expect(pairingFailure(reason)).toBe(expected)
  })
})
