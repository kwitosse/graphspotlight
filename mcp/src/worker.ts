import { createMcpHandler } from '@modelcontextprotocol/server'
import viewHtml from 'virtual:view-html'
import { createGraphServer } from './server'

const handler = createMcpHandler(() => createGraphServer({ viewHtml }))

// Any page may ask, because the server knows nothing that is secret.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Expose-Headers': '*'
}

/**
 * The server for a web address, for example as a Cloudflare Worker. It keeps
 * no data: every request brings its graph and gets it back.
 */
export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: CORS })
    const { body, status, headers } = await handler.fetch(request)
    const all = new Headers(headers)
    for (const [name, value] of Object.entries(CORS)) all.set(name, value)
    return new Response(body, { status, headers: all })
  }
}
