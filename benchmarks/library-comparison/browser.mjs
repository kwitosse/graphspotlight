import { createReadStream, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

import { chromium } from '@playwright/test'

export const root = path.dirname(fileURLToPath(import.meta.url))

export function parseOptions(defaults) {
  const options = { ...defaults }
  const args = process.argv.slice(2)
  for (let index = 0; index < args.length; index++) {
    const name = args[index].replace(/^--/, '')
    if (!(name in defaults)) throw new Error(`Unknown option --${name}`)
    if (typeof defaults[name] === 'boolean') options[name] = true
    else if (typeof defaults[name] === 'number')
      options[name] = Number(args[++index])
    else options[name] = args[++index]
  }
  return options
}

export const browserDefaults = {
  /** Installed browser to use, for example `chrome`. */
  channel: '',
  chromium: '',
  'browser-args': '',
  headless: false
}

export function launch(options) {
  return chromium.launch({
    headless: options.headless,
    ...(options.channel ? { channel: options.channel } : {}),
    ...(options.chromium ? { executablePath: options.chromium } : {}),
    args: [
      '--window-size=1320,960',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      ...options['browser-args'].split(' ').filter(Boolean)
    ]
  })
}

export async function serveDist() {
  const directory = path.join(root, 'dist')
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8'
  }
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost')
    const file = path.join(directory, path.normalize(pathname))
    if (!file.startsWith(directory + path.sep) || !existsSync(file))
      return response.writeHead(404).end()
    response.writeHead(200, {
      'content-type': types[path.extname(file)] ?? 'application/octet-stream'
    })
    createReadStream(file).pipe(response)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => (server.closeAllConnections(), server.close())
  }
}
