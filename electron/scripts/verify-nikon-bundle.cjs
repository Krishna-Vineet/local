const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

function verifyNikonBundle(projectDir) {
  const root = path.join(projectDir, 'resources', 'nikon', 'type0016')
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'))
  for (const name of ['Type0016.md3', 'NkdPTP.dll', 'NkRoyalmile.dll', 'dnssd.dll']) {
    const bytes = fs.readFileSync(path.join(root, 'x64', name))
    const expected = manifest.files[name]
    const hash = crypto.createHash('sha256').update(bytes).digest('hex')
    if (!expected || bytes.length !== expected.bytes || hash !== expected.sha256) {
      throw new Error(`Nikon bundle integrity check failed: ${name}`)
    }
    const pe = bytes.readUInt32LE(0x3c)
    if (bytes.toString('ascii', 0, 2) !== 'MZ' || bytes.readUInt32LE(pe) !== 0x4550 || bytes.readUInt16LE(pe + 4) !== 0x8664) {
      throw new Error(`Nikon bundle must contain genuine x64 PE binaries: ${name}`)
    }
  }
  console.log('Nikon Type0016 x64 bundle hashes and architecture verified')
}
module.exports = { verifyNikonBundle }
if (require.main === module) verifyNikonBundle(path.join(__dirname, '..'))
