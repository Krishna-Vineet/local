// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BoothSnapshot, Installation } from './types'

const api = vi.hoisted(() => ({ bootstrap: vi.fn(), heartbeat: vi.fn() }))
const storage = vi.hoisted(() => ({
  getInstallation: vi.fn(), clearInstallation: vi.fn(), clearDeviceIdentity: vi.fn(), hardware: vi.fn(),
}))
const cache = vi.hoisted(() => ({ readCachedSnapshot: vi.fn(), cacheSnapshot: vi.fn(), clearCachedSnapshot: vi.fn() }))
vi.mock('./services/api', () => ({ boothApi: api }))
vi.mock('./services/bridge', () => ({ bridge: storage }))
vi.mock('./services/cache', () => cache)
vi.mock('./screens/ConnectionScreens', () => ({
  BootScreen: () => <div>Booting</div>,
  LoginScreen: ({ error }: { error: string | null }) => <div>Login screen {error}</div>,
  WaitingScreen: ({ error, onRefresh }: { error: string | null; onRefresh: () => void }) => <div>Waiting screen {error}<button onClick={onRefresh}>Check for event</button></div>,
  StandbyScreen: ({ onRetry }: { onRetry: () => void }) => <button onClick={onRetry}>Reconnect</button>,
}))
import App from './App'

const saved = { deviceUuid: 'uuid', deviceToken: 'token', deviceId: 'device' } as Installation
const snapshot = { settings: { boothTimeoutSec: 90 }, event: null } as BoothSnapshot
const deleted = () => Object.assign(new Error('This device was removed from HappyPix. Pair a new booth.'), { status: 410, code: 'device_deleted' })
let root: Root
let container: HTMLDivElement

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  storage.getInstallation.mockResolvedValue(saved)
  storage.clearInstallation.mockResolvedValue(undefined)
  storage.clearDeviceIdentity.mockResolvedValue(undefined)
  storage.hardware.mockResolvedValue({})
  api.heartbeat.mockResolvedValue({ changed: false })
  cache.readCachedSnapshot.mockReturnValue(null)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.useRealTimers()
})
async function render() { await act(async () => { root.render(<App />) }) }
async function click() { await act(async () => { container.querySelector('button')!.click() }) }
function expectClearedLogin() {
  expect(container.textContent).toContain('Login screen')
  expect(container.textContent).not.toContain('Waiting screen')
  expect(storage.clearInstallation).toHaveBeenCalled()
  expect(storage.clearDeviceIdentity).toHaveBeenCalled()
  expect(cache.clearCachedSnapshot).toHaveBeenCalled()
}

describe('CRM-removed booth pairing', () => {
  it('returns to login on manual event check and clears persisted pairing/cache', async () => {
    api.bootstrap.mockResolvedValueOnce(snapshot).mockRejectedValueOnce(deleted())
    await render()
    expect(container.textContent).toContain('Waiting screen')
    await click()
    expectClearedLogin()
    expect(container.textContent).not.toContain('Could not check')
  })
  it('does not restore cached event data when startup receives 410', async () => {
    cache.readCachedSnapshot.mockReturnValue(snapshot)
    api.bootstrap.mockRejectedValue(deleted())
    await render()
    expectClearedLogin()
  })
  it('returns to login when reconnect discovers deletion', async () => {
    api.bootstrap.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockRejectedValueOnce(deleted())
    await render()
    expect(container.textContent).toContain('Reconnect')
    await click()
    expectClearedLogin()
  })
  it('returns to login on the next heartbeat after CRM deletion', async () => {
    api.bootstrap.mockResolvedValue(snapshot)
    api.heartbeat.mockRejectedValue(deleted())
    await render()
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expectClearedLogin()
  })
  it('retains pairing and waiting UI for an ordinary network failure', async () => {
    api.bootstrap.mockResolvedValueOnce(snapshot).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await render()
    await click()
    expect(container.textContent).toContain('Waiting screen')
    expect(container.textContent).toContain('Failed to fetch')
    expect(storage.clearInstallation).not.toHaveBeenCalled()
  })
  it('shows login even when persistent credential cleanup fails', async () => {
    api.bootstrap.mockRejectedValue(deleted())
    storage.clearInstallation.mockRejectedValue(new Error('Disk unavailable'))
    await render()
    expectClearedLogin()
  })
  it('ignores a late heartbeat snapshot after a manual deletion response', async () => {
    api.bootstrap.mockResolvedValueOnce(snapshot).mockRejectedValueOnce(deleted())
    let complete!: (value: { changed: boolean; snapshot: BoothSnapshot }) => void
    api.heartbeat.mockImplementation(() => new Promise((resolve) => { complete = resolve }))
    await render()
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    await click()
    await act(async () => { complete({ changed: true, snapshot }) })
    expectClearedLogin()
  })
})
