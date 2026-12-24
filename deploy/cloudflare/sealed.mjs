// Offline only. One v1 envelope = 12-byte nonce || ciphertext || 16-byte GCM tag.
// Plaintext = 4-byte big-endian ZIP length || ZIP || SHA-256 manifest.
import { Buffer } from 'node:buffer'
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes
} from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

const zipLimit = 48 * 1024 ** 2
const sumsLimit = 4 * 1024 ** 2
const digest = (b) => createHash('sha256').update(b).digest('hex')
const output = { flag: 'wx', mode: 0o600 }
function check(ok) {
  if (!ok) throw new Error()
}
function read(path, limit) {
  const stat = lstatSync(path)
  check(stat.isFile() && stat.size > 0 && stat.size <= limit)
  const data = readFileSync(path)
  check(data.length === stat.size)
  return data
}

function run() {
  const [mode, pinsPath, input, dest] = process.argv.slice(2)
  check(process.argv.length === 6 && (mode === 'seal' || mode === 'open'))
  const { sealed_sha256: sealed, ...pins } = JSON.parse(read(pinsPath, 16384))
  const hash = (s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)
  check(
    typeof pins.revision === 'string' && /^[0-9a-f]{40}$/.test(pins.revision)
  )
  check(pins.origin === 'https://graphspotlight.dev')
  check(hash(pins.export_sha256) && hash(pins.export_manifest_sha256))
  // Exclude only the hash of the ciphertext being created. The source
  // revision stays fixed when a subsequent review commit records this hash.
  const aad = Buffer.from(
    JSON.stringify([
      'kwitosse/graphspotlight',
      '1476540846',
      'graphspotlight-production',
      'checked-v1',
      Object.entries(pins).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    ])
  )
  const keyText =
    mode === 'seal'
      ? readFileSync(0, 'utf8').replace(/\r?\n$/, '')
      : process.env.SITE_KEY
  check(hash(keyText))
  const key = Buffer.from(keyText, 'hex')
  function verify(zip, sums) {
    check(
      zip.length > 0 &&
        zip.length <= zipLimit &&
        digest(zip) === pins.export_sha256
    )
    check(
      sums.length > 0 &&
        sums.length <= sumsLimit &&
        digest(sums) === pins.export_manifest_sha256
    )
  }
  if (mode === 'seal') {
    check(sealed === undefined)
    const zip = read(join(input, 'checked.zip'), zipLimit)
    const sums = read(join(input, 'checked.SHA256SUMS.txt'), sumsLimit)
    verify(zip, sums)
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    cipher.setAAD(aad)
    const size = Buffer.alloc(4)
    size.writeUInt32BE(zip.length)
    const bytes = Buffer.concat([
      nonce,
      cipher.update(size),
      cipher.update(zip),
      cipher.update(sums),
      cipher.final(),
      cipher.getAuthTag()
    ])
    writeFileSync(dest, bytes, output)
    process.stdout.write(digest(bytes) + '\n')
    return
  }
  const bytes = read(input, zipLimit + sumsLimit + 32)
  check(bytes.length > 32 && hash(sealed) && digest(bytes) === sealed)
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12), {
    authTagLength: 16
  })
  cipher.setAAD(aad)
  cipher.setAuthTag(bytes.subarray(-16))
  const body = Buffer.concat([
    cipher.update(bytes.subarray(12, -16)),
    cipher.final()
  ])
  const end = 4 + body.readUInt32BE(0)
  const zip = body.subarray(4, end)
  const sums = body.subarray(end)
  verify(zip, sums)
  mkdirSync(dest, { mode: 0o700 })
  writeFileSync(join(dest, 'checked.zip'), zip, output)
  writeFileSync(join(dest, 'checked.SHA256SUMS.txt'), sums, output)
}

try {
  run()
} catch {
  process.stderr.write('Sealed website input rejected.\n')
  process.exitCode = 1
}
