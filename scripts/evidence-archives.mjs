import { createHash } from 'node:crypto'
import { cp, lstat, mkdir, readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

// Only this deliberately public documentation subtree admits arbitrary file types.
export async function copyEvidenceArchives(docsSource, docsOutput) {
  const source = path.join(docsSource, 'evidence')
  for (const relative of await evidenceFiles(source)) {
    const destination = path.join(docsOutput, 'evidence', relative)
    await mkdir(path.dirname(destination), { recursive: true })
    await cp(path.join(source, relative), destination)
  }
}

/** Fail assembly before success if published evidence differs from its manifest. */
export async function verifyEvidenceArchives(
  docsOutput,
  docsSource = docsOutput
) {
  const root = path.join(docsOutput, 'evidence')
  // Inspect output too, so no published parent path can traverse a symlink.
  await evidenceFiles(root)
  const referenceRoot = path.join(docsSource, 'evidence')
  const files = await evidenceFiles(referenceRoot)
  let checked = 0
  for (const relative of files.filter(
    (name) => path.basename(name) === 'manifest.json'
  )) {
    const directory = path.dirname(path.join(root, relative))
    const sourceBytes = await readFile(path.join(referenceRoot, relative))
    const publishedBytes = await readFile(path.join(root, relative))
    if (!sourceBytes.equals(publishedBytes))
      throw new Error(`Published evidence manifest changed: ${relative}`)
    const manifest = JSON.parse(sourceBytes.toString('utf8'))
    if (
      !manifest.files ||
      typeof manifest.files !== 'object' ||
      Array.isArray(manifest.files)
    )
      throw new Error(`Invalid evidence manifest: ${relative}`)
    for (const [name, expected] of Object.entries(manifest.files)) {
      if (
        !name ||
        name.includes('\\') ||
        name.includes('\0') ||
        path.posix.isAbsolute(name) ||
        path.posix.normalize(name) !== name ||
        name
          .split('/')
          .some((part) => part === '.' || part === '..' || !part) ||
        !expected ||
        !Number.isSafeInteger(expected.bytes) ||
        expected.bytes < 0 ||
        !/^[a-f0-9]{64}$/.test(expected.sha256)
      )
        throw new Error(`Invalid evidence manifest entry: ${relative}: ${name}`)
      const file = path.join(directory, name)
      const stat = await lstat(file)
      if (!stat.isFile())
        throw new Error(`Evidence entry is not a regular file: ${name}`)
      const bytes = await readFile(file)
      if (
        bytes.length !== expected.bytes ||
        createHash('sha256').update(bytes).digest('hex') !== expected.sha256
      )
        throw new Error(
          `Published evidence byte/hash mismatch: ${relative}: ${name}`
        )
      checked++
    }
  }
  return checked
}

async function evidenceFiles(root, relative = '') {
  const directory = path.join(root, relative)
  let entries
  try {
    const stat = await lstat(directory)
    if (!stat.isDirectory())
      throw new Error(
        `Evidence directory must be a real directory: ${directory}`
      )
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT' && relative === '') return []
    throw error
  }
  const files = []
  for (const entry of entries) {
    const name = path.join(relative, entry.name)
    if (entry.isDirectory()) files.push(...(await evidenceFiles(root, name)))
    else if (entry.isFile()) files.push(name)
    else
      throw new Error(
        `Evidence cannot publish symbolic links or special files: ${name}`
      )
  }
  return files
}
