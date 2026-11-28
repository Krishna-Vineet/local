const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { verifyNikonBundle } = require('./verify-nikon-bundle.cjs')

module.exports = async function beforePack(context) {
  if (context.electronPlatformName !== 'win32') return
  if (process.platform !== 'win32') {
    throw new Error('Build the Windows distribution on Windows so the Microsoft runtime signature can be verified.')
  }
  verifyNikonBundle(context.packager.projectDir)
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
    path.join(__dirname, 'Prepare-WindowsRuntime.ps1')], { stdio: 'inherit' })
}
