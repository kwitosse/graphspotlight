import { createServer } from 'node:http'
import { createFeed } from './src/feed.ts'
import type { Send } from './src/feed.ts'
import { randomChange, sample } from './src/sample.ts'

const feed = createFeed(sample)
const change = () => feed.publish(randomChange(feed.state()))
setInterval(change, 2000)

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost')
  if (url.pathname === '/events') {
    const send: Send = (event, data, id) => {
      if (id) response.write(`id: ${id}\n`)
      response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    }
    response.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache'
    })
    const lastId =
      request.headers['last-event-id'] ?? url.searchParams.get('after') ?? ''
    const unsubscribe = feed.subscribe(String(lastId), send)
    const ping = setInterval(() => send('ping', null), 2000)
    response.on('close', () => {
      clearInterval(ping)
      unsubscribe()
    })
  } else if (url.pathname === '/state') {
    response.end(JSON.stringify(feed.state()))
  } else if (url.pathname === '/burst' && request.method === 'POST') {
    for (let i = 0; i < 200; i++) setTimeout(change, i * 5)
    response.end('200 changes in one second\n')
  } else {
    response.writeHead(404).end()
  }
}).listen(4000, '127.0.0.1')
