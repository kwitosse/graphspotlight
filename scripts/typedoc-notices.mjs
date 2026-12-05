import { copyFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { JSX } from 'typedoc'

const require = createRequire(import.meta.url)
const typedoc = require.resolve('typedoc/package.json')
const lunr = createRequire(typedoc).resolve('lunr/package.json')

/** Keep the reference and its bundled search library attributable offline. */
export function load(app) {
  const notices = [typedoc, lunr].map((file) => {
    const { name, version, license } = require(file)
    return {
      source: join(dirname(file), 'LICENSE'),
      filename: `${name}-${version}-LICENSE.txt`,
      label: `${name === 'typedoc' ? 'TypeDoc' : 'Lunr'} ${version} (${license})`
    }
  })

  app.renderer.hooks.on('footer.begin', ({ page }) => {
    if (page.url !== 'index.html') return
    const [generator, search] = notices.map(({ filename, label }) =>
      JSX.createElement('a', { href: `third-party/${filename}` }, label)
    )
    return JSX.createElement(
      'p',
      null,
      'Reference generated with ',
      generator,
      '. Search uses ',
      search,
      '.'
    )
  })

  app.renderer.postRenderAsyncJobs.push(async ({ outputDirectory }) => {
    const directory = join(outputDirectory, 'third-party')
    await mkdir(directory, { recursive: true })
    for (const { source, filename } of notices)
      await copyFile(source, join(directory, filename))
  })
}
