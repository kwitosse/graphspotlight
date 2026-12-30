import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

/** A file of this repository. */
export const read = (path: string) =>
  readFile(new URL(`../../../${path}`, import.meta.url), 'utf8')

const types: Record<string, string> = {
  js: 'text/javascript',
  svg: 'image/svg+xml'
}
const servers: Server[] = []
/** A server on its own address, as a CDN is. */
export async function serve(
  files: Record<string, string>,
  headers: Record<string, string> = {}
): Promise<string> {
  const server = createServer((request, response) => {
    const body = files[request.url ?? '']
    response.writeHead(body === undefined ? 404 : 200, {
      'content-type': types[request.url?.split('.')[1] ?? ''] ?? 'text/html',
      ...headers
    })
    response.end(body)
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

export function closeServers(): void {
  for (const server of servers.splice(0)) server.close()
}
