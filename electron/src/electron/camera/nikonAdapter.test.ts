import { EventEmitter } from 'node:events'
import { PassThrough, Writable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ spawn: vi.fn(), log: vi.fn() }))
vi.mock('node:child_process', () => ({ spawn: mocks.spawn }))
vi.mock('node:fs', () => ({ default: { existsSync: () => true, appendFileSync: mocks.log } }))
vi.mock('electron', () => ({ app: { getPath: () => '/tmp', getAppPath: () => '/app', isPackaged: false } }))
import { NikonAdapter } from './nikonAdapter.js'

class FakeBridge extends EventEmitter {
  stdout = new PassThrough()
  stderr = new PassThrough()
  killed = false
  exitCode: number | null = null
  commands: Array<{ id: number; cmd: string }> = []
  stdin = new Writable({ write: (chunk, _encoding, callback) => {
    const command = JSON.parse(String(chunk)) as { id: number; cmd: string }
    this.commands.push(command)
    const data = command.cmd === 'init' ? { api: 'MAIDEntryPoint', sdkDir: 'C:/sdk', processBits: 64 }
      : command.cmd === 'devices' ? { devices: [] }
        : command.cmd === 'connect' ? { connected: true, name: 'D5600', id: 7 } : {}
    queueMicrotask(() => this.line({ id: command.id, ok: true, data }))
    callback()
  } })
  line(value: unknown) { this.stdout.write(JSON.stringify(value) + '\n') }
  kill() { this.killed = true; return true }
  close(code: number) { this.exitCode = code; this.emit('close', code) }
}
const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
let child: FakeBridge
let adapter: NikonAdapter
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true })
  child = new FakeBridge()
  mocks.spawn.mockReturnValue(child)
  adapter = new NikonAdapter()
})
afterEach(async () => {
  await adapter.stop()
  Object.defineProperty(process, 'platform', platform)
  vi.unstubAllEnvs()
  vi.useRealTimers()
})
function ready() { child.line({ id: 0, ok: true, data: { ready: true } }) }

describe('Nikon bridge startup lifecycle', () => {
  it('ignores alternate engine selection and uses only the app resource bridge', async () => {
    vi.stubEnv('HAPPYPIX_CAMERA_ENGINE', 'universal')
    vi.stubEnv('HAPPYPIX_NIKON_SDK_DIR', 'C:/external-sdk')
    const starting = adapter.start()
    ready()
    await starting
    const args = mocks.spawn.mock.calls[0][1] as string[]
    expect(args[args.indexOf('-File') + 1].replaceAll('\\', '/')).toBe('/app/resources/nikon/NikonBridge.ps1')
  })

  it('preserves and logs the native startup error instead of timing out connect', async () => {
    const starting = adapter.start()
    const failed = expect(starting).rejects.toThrow('LoadLibrary failed (Windows 126)')
    child.line({ id: 0, ok: false, error: 'Type0016 LoadLibrary failed (Windows 126)' })
    child.close(1)
    await failed
    await expect(adapter.listDevices()).rejects.toThrow('LoadLibrary failed (Windows 126)')
    expect(mocks.log.mock.calls.some((call) => String(call[1]).includes('LoadLibrary failed (Windows 126)'))).toBe(true)
    expect(adapter.listenerCount('ready')).toBe(0)
    expect(adapter.listenerCount('bridge_failure')).toBe(0)
  })
  it('rejects immediately when the process exits with code zero before ready', async () => {
    const starting = adapter.start()
    const failed = expect(starting).rejects.toThrow('code 0')
    child.close(0)
    await failed
    expect(adapter.isReady).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('waits for SDK init before sending a renderer connect and shares startup', async () => {
    const starting = adapter.start()
    const secondStart = adapter.start()
    const connecting = adapter.connect()
    expect(mocks.spawn).toHaveBeenCalledTimes(1)
    expect(child.commands).toEqual([])
    ready()
    await Promise.all([starting, secondStart])
    await expect(connecting).resolves.toMatchObject({ connected: true })
    expect(child.commands.map((command) => command.cmd)).toEqual(['init', 'devices', 'connect'])
  })
  it('never writes to a naturally exited process whose killed flag is false', async () => {
    const starting = adapter.start()
    ready()
    await starting
    const count = child.commands.length
    child.close(0)
    expect(child.killed).toBe(false)
    await expect(adapter.listDevices()).rejects.toThrow('code 0')
    expect(child.commands).toHaveLength(count)
  })
  it('kills a hung startup and removes handshake listeners', async () => {
    const starting = adapter.start()
    const failed = expect(starting).rejects.toThrow('start timeout')
    await vi.advanceTimersByTimeAsync(30_000)
    await failed
    expect(child.killed).toBe(true)
    expect(adapter.listenerCount('ready')).toBe(0)
    expect(adapter.listenerCount('bridge_failure')).toBe(0)
  })
  it('accepts a fresh startup after failure without retaining an old handshake listener', async () => {
    const first = adapter.start()
    const failed = expect(first).rejects.toThrow('bad module')
    child.line({ id: 0, ok: false, error: 'bad module' })
    await failed
    child = new FakeBridge()
    mocks.spawn.mockReturnValue(child)
    const retry = adapter.start()
    ready()
    await retry
    expect(adapter.isReady).toBe(true)
    expect(mocks.spawn).toHaveBeenCalledTimes(2)
  })
})
