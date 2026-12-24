import { mkdtemp, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import type { ReadableStream } from 'node:stream/web'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import viewHtml from 'virtual:view-html'
import { version } from '../package.json'
import { readGraphFile } from './files'
import { createPage } from './page'
import { createGraphServer, type LocalFeatures } from './server'
import worker from './worker'

const HELP = `GraphSpotlight MCP server ${version}

Usage:
  graphspotlight-mcp                Talk to an assistant on this computer (stdio)
  graphspotlight-mcp --http [port]  Listen on http://127.0.0.1:3917/mcp
`

let folder: Promise<string> | undefined
const local: LocalFeatures = {
  readFile: readGraphFile,
  async savePage(payload) {
    // Readable by this user only.
    folder ??= mkdtemp(path.join(tmpdir(), 'graphspotlight-'))
    const file = path.join(await folder, `${payload.id}.html`)
    await writeFile(file, createPage(viewHtml, payload))
    return file
  }
}

const [option, value] = process.argv.slice(2)
if (option === '--http') listen(Number(value ?? 3917))
else if (option === '--version') console.log(version)
else if (option === undefined || option === '--stdio')
  serveStdio(() => createGraphServer({ viewHtml, local }), {
    onerror: (error) => console.error(error.message)
  })
else {
  console.log(HELP)
  process.exitCode = option === '--help' ? 0 : 1
}

/** For tests and tunnels. Has no access to files, like the hosted server. */
function listen(port: number) {
  createServer(async (incoming, outgoing) => {
    try {
      const chunks: Buffer[] = []
      for await (const chunk of incoming) chunks.push(chunk as Buffer)
      const url = new URL(incoming.url ?? '/', 'http://127.0.0.1')
      if (url.pathname !== '/mcp') return void outgoing.writeHead(404).end()
      const response = await worker.fetch(
        new Request(url, {
          method: incoming.method ?? 'GET',
          headers: Object.entries(incoming.headers).flatMap(([name, entry]) =>
            entry === undefined
              ? []
              : [[name, String(entry)] as [string, string]]
          ),
          ...(chunks.length > 0 ? { body: Buffer.concat(chunks) } : {})
        })
      )
      outgoing.writeHead(response.status, Object.fromEntries(response.headers))
      if (response.body)
        Readable.fromWeb(response.body as ReadableStream<Uint8Array>).pipe(
          outgoing
        )
      else outgoing.end()
    } catch (error) {
      console.error(error)
      if (!outgoing.headersSent) outgoing.writeHead(500)
      outgoing.end()
    }
  }).listen(port, '127.0.0.1', () =>
    console.error(`GraphSpotlight listens on http://127.0.0.1:${port}/mcp`)
  )
}
