import { cp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { storybookLicense } from './pinned-package-license.mjs'
import { catalog, root } from './storybook-inventory.mjs'

const output = path.join(root, 'dist/storybook')
const require = createRequire(path.join(catalog, 'package.json'))
const storybook = path.dirname(require.resolve('storybook/package.json'))
await cp(
  path.join(catalog, '.generated/coverage.json'),
  path.join(output, 'coverage.json')
)
const bytes = await readFile(path.join(storybook, 'package.json'))
const license = await storybookLicense(JSON.parse(bytes), bytes)
if (!license) throw new Error('Missing pinned license for Storybook manager.')
await writeFile(path.join(output, 'STORYBOOK-LICENSE.txt'), license.bytes)

// Use the site system font and omit upstream font binaries and process metadata.
for (const entry of await readdir(output, { recursive: true }))
  if (
    /^(?:.*[\\/])?nunito-sans-[a-z-]+\.woff2$/.test(entry) ||
    entry === 'project.json'
  )
    await rm(path.join(output, entry))
for (const entry of ['index.html', 'iframe.html']) {
  const filename = path.join(output, entry)
  const html = (await readFile(filename, 'utf8'))
    .replace(/@font-face\s*\{[^}]*nunito-sans-[^}]*\}/g, '')
    .replace(/<title>[^<]*<\/title>/, '<title>GraphSpotlight Storybook</title>')
  await writeFile(filename, html)
}
