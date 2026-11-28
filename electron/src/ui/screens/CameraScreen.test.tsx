// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BoothTemplate, CapturedPhoto } from '../types'

const mocks = vi.hoisted(() => ({ capture: vi.fn(), reportCamera: vi.fn(), recordCapture: vi.fn() }))
vi.mock('../services/bridge', () => ({ bridge: { reportCamera: mocks.reportCamera, recordCapture: mocks.recordCapture } }))
vi.mock('../services/sound', () => ({ sound: { countdown: vi.fn(), shutter: vi.fn() } }))
import { CameraScreen } from './CameraScreen'

let container: HTMLDivElement
let root: Root
let onComplete = vi.fn<(photos: CapturedPhoto[]) => void>()
beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Object.defineProperty(window, 'booth', { configurable: true, value: { nikon: {
    getStatus: vi.fn().mockResolvedValue({ connected: true, provider: 'nikon-sdk', model: 'D5600', batteryPct: null }),
    startLiveView: vi.fn().mockResolvedValue({ ok: true }),
    stopLiveView: vi.fn().mockResolvedValue({ ok: true }),
    autoFocus: vi.fn().mockResolvedValue({ ok: true }),
    onLiveViewFrame: vi.fn().mockReturnValue(() => {}),
    capture: mocks.capture,
  } } })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  onComplete = vi.fn<(photos: CapturedPhoto[]) => void>()
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  Object.defineProperty(window, 'booth', { configurable: true, value: undefined })
  vi.useRealTimers()
})
async function render() {
  await act(async () => { root.render(<CameraScreen template={{ layout: { slots: 2 } } as BoothTemplate} onComplete={onComplete} />) })
}
async function clickShutter() { await act(async () => { container.querySelector<HTMLButtonElement>('.shutter-button')!.click() }) }
const photo = (value: string) => ({ success: true, dataUrl: `data:image/jpeg;base64,${value}` })

describe('retrying a refused Nikon shot', () => {
  it('keeps successful photos and resumes at the missing shot after a focus error', async () => {
    mocks.capture.mockResolvedValueOnce(photo('first'))
      .mockResolvedValueOnce({ success: false, error: 'Camera could not lock focus (137)' })
      .mockResolvedValueOnce(photo('second'))
      .mockResolvedValueOnce(photo('third'))
      .mockResolvedValueOnce(photo('fourth'))
    await render()
    await clickShutter()
    await act(async () => { await vi.advanceTimersByTimeAsync(6000) })
    expect(mocks.capture).toHaveBeenCalledTimes(2)
    expect(container.querySelector<HTMLImageElement>('img[alt="Capture 1"]')?.src).toContain('first')
    expect(container.textContent).toContain('could not lock focus')
    expect(container.textContent).toContain('Retry shot 2')
    expect(onComplete).not.toHaveBeenCalled()
    await clickShutter()
    expect(container.textContent).not.toContain('could not lock focus')
    expect(container.querySelector('img[alt="Capture 1"]')).not.toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(9000) })
    expect(mocks.capture).toHaveBeenCalledTimes(5)
    expect(onComplete).toHaveBeenCalledTimes(1)
    const completed = onComplete.mock.calls[0][0] as CapturedPhoto[]
    expect(completed.map((image) => image.dataUrl)).toEqual(['first', 'second', 'third', 'fourth'].map((value) => photo(value).dataUrl))
    expect(mocks.recordCapture).toHaveBeenCalledTimes(4)
  })
})
