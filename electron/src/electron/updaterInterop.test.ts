import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// `electron-updater` is CommonJS. An ESM named import crashes Electron during
// load with "Named export 'autoUpdater' not found", so main.ts must go through
// the package's default export instead.
const mainSource = readFileSync(new URL('./main.ts', import.meta.url), 'utf8')

describe('electron-updater CommonJS interop', () => {
  it('main process uses the default import, not a named import', () => {
    expect(mainSource).toMatch(/import updater from 'electron-updater'/)
    expect(mainSource).not.toMatch(/import\s*\{[^}]*\bautoUpdater\b[^}]*\}\s*from\s*'electron-updater'/)
  })

  it('autoUpdater is reachable from the default export', async () => {
    const updater = (await import('electron-updater')).default
    expect(updater).toBeTypeOf('object')
    // Checking the descriptor avoids instantiating the platform updater,
    // which can only happen inside the Electron main process.
    expect(Object.prototype.hasOwnProperty.call(updater, 'autoUpdater')).toBe(true)
  })
})
