import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

const execute = promisify(execFile)
const library = fileURLToPath(new URL('../', import.meta.url))
const cli = join(library, 'scripts/quality-evidence.mjs')
const html = '<script type="module" src="./entry.js"></script>'
const moduleSource = 'import "./dependency.js"'

it.each([
  { label: 'direct origin-root route', prefix: '', redirect: undefined },
  { label: 'direct prefixed route', prefix: '/preview', redirect: undefined },
  { label: 'redirected HTML', prefix: '/preview', redirect: 'html' },
  { label: 'redirected entry module', prefix: '', redirect: 'module' }
])('checks artifact provenance for a $label', async ({ prefix, redirect }) => {
  const fixture = await mkdtemp(join(tmpdir(), 'graphora-quality-artifact-'))
  const route = `${prefix}/performance/combined-quality/`
  const entry = `${route}entry.js`
  const stamp = `${route}quality-build.json`
  const relocated = `/relocated${route}`
  const requests: string[] = []
  const server = createServer((request, response) => {
    const path = request.url ?? ''
    requests.push(path)
    if (path === route) {
      if (redirect === 'html')
        response.writeHead(302, { location: relocated }).end()
      else response.end(html)
    } else if (path === entry) {
      if (redirect === 'module')
        response.writeHead(307, { location: `${relocated}entry.js` }).end()
      else response.end(moduleSource)
    } else if (path === relocated) response.end(html)
    else if (path === `${relocated}entry.js`)
      response.end(redirect === 'module' ? moduleSource : 'wrong module')
    else response.writeHead(404).end('{}')
  })

  try {
    await Promise.all([
      writeFile(join(fixture, 'index.html'), html),
      writeFile(join(fixture, 'entry.js'), moduleSource),
      new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', resolve)
      })
    ])

    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const message = redirect
      ? `Artifact URL must be served directly without redirect: ${origin}${redirect === 'html' ? route : entry}`
      : 'Combined artifact was not built from this clean source revision.'
    // The build-stamp sentinel stops the direct case before any browser launch.
    await expect(
      execute(process.execPath, [
        cli,
        '--phase',
        'smoke',
        '--source-root',
        library,
        '--artifact-root',
        fixture,
        '--base-url',
        `${origin}${prefix}`
      ])
    ).rejects.toMatchObject({
      code: 1,
      stdout: `${JSON.stringify({ kind: 'quality-error', message })}\n`
    })
    expect(requests).toEqual([
      route,
      ...(redirect === 'html' ? [] : [entry]),
      ...(redirect ? [] : [stamp])
    ])
  } finally {
    await Promise.all([
      new Promise<void>((resolve) => server.close(() => resolve())),
      rm(fixture, { recursive: true, force: true })
    ])
  }
})
