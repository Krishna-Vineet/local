import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WebContents } from 'electron'

const camera = vi.hoisted(() => ({
  startLiveView: vi.fn().mockResolvedValue({ ok: true }),
  stopLiveView: vi.fn().mockResolvedValue(undefined),
  getLiveViewFrame: vi.fn(),
}))
vi.mock('./cameraManager.js', () => ({ cameraManager: camera }))
vi.mock('./nikonAdapter.js', () => ({ nikonAdapter: { isReady: false } }))
import { liveViewService } from './liveViewService.js'

afterEach(async () => {
  await liveViewService.shutdown()
  liveViewService.setPaused(false)
  vi.useRealTimers()
  vi.clearAllMocks()
})

function sender() {
  return { on: vi.fn(), isDestroyed: () => false, send: vi.fn() } as unknown as WebContents
}

describe('synchronous MAID live-view backpressure', () => {
  it('keeps at most one frame read in flight rather than queueing USB requests', async () => {
    vi.useFakeTimers()
    let finish!: (value: string | null) => void
    camera.getLiveViewFrame.mockImplementation(() => new Promise<string | null>((resolve) => { finish = resolve }))
    await liveViewService.start(sender())
    await vi.advanceTimersByTimeAsync(500)
    expect(camera.getLiveViewFrame).toHaveBeenCalledTimes(1)
    finish('jpeg')
    await Promise.resolve()
    await vi.advanceTimersByTimeAsync(42)
    expect(camera.getLiveViewFrame).toHaveBeenCalledTimes(2)
    finish(null)
    await Promise.resolve()
  })

  it('does not publish a pending frame after capture pauses the preview', async () => {
    vi.useFakeTimers()
    let finish!: (value: string) => void
    camera.getLiveViewFrame.mockImplementation(() => new Promise<string>((resolve) => { finish = resolve }))
    const window = sender()
    await liveViewService.start(window)
    await vi.advanceTimersByTimeAsync(42)
    liveViewService.setPaused(true)
    finish('stale-frame')
    await Promise.resolve()
    await vi.advanceTimersByTimeAsync(100)
    expect(window.send).not.toHaveBeenCalled()
    expect(camera.getLiveViewFrame).toHaveBeenCalledTimes(1)
  })
})
