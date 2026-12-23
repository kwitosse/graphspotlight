import type { OtlpAttribute, OtlpSpan, OtlpTraces } from './otlp'

/**
 * Synthetic traces of a small online shop, in the same OTLP/JSON shape a
 * Collector exports. Halfway through, the external card processor slows down
 * and starts to time out. All names, times and numbers are invented.
 */
export const sampleStart = Date.UTC(2026, 2, 3, 10, 0)
export const incidentStart = sampleStart + 15 * 60_000
const sampleEnd = sampleStart + 30 * 60_000

/** Invented limits in calls per minute. The card processor fills up first. */
export const sampleCapacities: Readonly<Record<string, number>> = {
  'service:storefront > service:api-gateway': 90,
  'service:api-gateway > service:catalog': 80,
  'service:api-gateway > service:auth': 60,
  'service:api-gateway > service:checkout': 30,
  'service:auth > database:sessions': 100,
  'service:catalog > database:product-cache': 140,
  'service:catalog > database:catalog-db': 14,
  'service:checkout > service:cart': 40,
  'service:checkout > service:inventory': 27,
  'service:checkout > service:payment': 25,
  'service:checkout > service:orders': 28,
  'service:cart > database:carts': 75,
  'service:inventory > database:inventory-db': 33,
  'service:payment > database:payments-db': 50,
  'service:payment > external:cards.example': 19,
  'service:orders > database:orders-db': 45,
  'service:orders > service:shipping (async)': 26,
  'service:orders > service:notifications (async)': 22,
  'service:shipping > database:orders-db': 40,
  'service:notifications > external:mail.example': 15
}

const INTERNAL_SERVER_ERROR = 500
const BAD_GATEWAY = 502

interface Outcome {
  end: number
  failed?: boolean
  status?: number
  message?: string
}
interface Parent {
  service: string
  spanId: string
}
type Values = Record<string, string | number>

export function createSampleTraces(seed = 7): OtlpTraces {
  const random = createRandom(seed)
  const spans = new Map<string, OtlpSpan[]>()
  const hex = (length: number) =>
    Array.from({ length }, () => Math.floor(random() * 16).toString(16)).join(
      ''
    )
  /** Long-tailed duration in milliseconds around a typical value. */
  const around = (typical: number) =>
    typical *
    Math.exp(
      0.35 *
        Math.sqrt(-2 * Math.log(1 - random())) *
        Math.cos(2 * Math.PI * random())
    )

  let traceId = ''
  function record(
    service: string,
    span: Pick<OtlpSpan, 'spanId' | 'name' | 'kind'> & {
      parentSpanId?: string
    },
    start: number,
    outcome: Outcome,
    values: Values
  ) {
    const list = spans.get(service) ?? []
    spans.set(service, list)
    list.push({
      traceId,
      ...span,
      startTimeUnixNano: nanos(start),
      endTimeUnixNano: nanos(outcome.end),
      attributes: attributes(values),
      status: outcome.failed ? { code: 2, message: outcome.message ?? '' } : {}
    })
  }

  /** HTTP request: a client span in the caller, a server span in the callee. */
  function request(
    from: Parent,
    service: string,
    route: string,
    start: number,
    handle: (self: Parent, start: number) => Outcome
  ): Outcome {
    const [method = 'GET', path = '/'] = route.split(' ')
    const client = hex(16)
    const self = { service, spanId: hex(16) }
    const received = start + around(1.2)
    const result = handle(self, received)
    const status =
      result.status ?? (result.failed ? INTERNAL_SERVER_ERROR : 200)
    const http = {
      'http.request.method': method,
      'http.response.status_code': status
    }
    record(
      service,
      { spanId: self.spanId, parentSpanId: client, name: route, kind: 2 },
      received,
      result,
      { ...http, 'http.route': path }
    )
    const answered = { ...result, status, end: result.end + around(1.2) }
    record(
      from.service,
      { spanId: client, parentSpanId: from.spanId, name: method, kind: 3 },
      start,
      answered,
      { ...http, 'server.address': service }
    )
    return answered
  }

  function query(
    from: Parent,
    system: string,
    database: string,
    operation: string,
    start: number,
    typical: number
  ): Outcome {
    const outcome = { end: start + around(typical) }
    record(
      from.service,
      { spanId: hex(16), parentSpanId: from.spanId, name: operation, kind: 3 },
      start,
      outcome,
      {
        'db.system.name': system,
        'db.namespace': database,
        'server.address': database
      }
    )
    return outcome
  }

  function external(
    from: Parent,
    host: string,
    route: string,
    start: number,
    outcome: Outcome
  ): Outcome {
    record(
      from.service,
      { spanId: hex(16), parentSpanId: from.spanId, name: route, kind: 3 },
      start,
      outcome,
      {
        'http.request.method': route.split(' ')[0] ?? 'POST',
        'server.address': host,
        ...(outcome.status
          ? { 'http.response.status_code': outcome.status }
          : {}),
        ...(outcome.failed ? { 'error.type': 'timeout' } : {})
      }
    )
    return outcome
  }

  function consume(
    from: Parent,
    service: string,
    topic: string,
    start: number,
    handle: (self: Parent, start: number) => Outcome
  ) {
    const self = { service, spanId: hex(16) }
    record(
      service,
      {
        spanId: self.spanId,
        parentSpanId: from.spanId,
        name: `process ${topic}`,
        kind: 5
      },
      start,
      handle(self, start),
      { 'messaging.system': 'kafka', 'messaging.destination.name': topic }
    )
  }

  /** The gateway checks the session before every signed-in request. */
  function verify(from: Parent, start: number) {
    return request(from, 'auth', 'GET /session', start, (auth, at) =>
      query(auth, 'redis', 'sessions', 'GET', at + 1, 1.5)
    )
  }

  function charge(from: Parent, start: number, incident: boolean) {
    return request(from, 'payment', 'POST /charges', start, (payment, at) => {
      const saved = query(
        payment,
        'postgresql',
        'payments-db',
        'INSERT charges',
        at + 2,
        6
      )
      const slow = incident ? around(1450) : around(180)
      const timedOut = slow > 2000 || (incident && random() < 0.12)
      const answer = external(
        payment,
        'cards.example',
        'POST /v1/authorize',
        saved.end,
        timedOut
          ? {
              end: saved.end + 2000,
              failed: true,
              message: 'Timed out after 2,000 ms'
            }
          : { end: saved.end + slow, status: 200 }
      )
      return answer.failed
        ? {
            end: answer.end + 3,
            failed: true,
            status: 504,
            message: 'Card processor timed out'
          }
        : { end: answer.end + around(4) }
    })
  }

  function checkout(from: Parent, start: number, incident: boolean) {
    return request(from, 'checkout', 'POST /checkout', start, (self, at) => {
      const cart = request(self, 'cart', 'GET /cart', at + 2, (service, now) =>
        query(service, 'redis', 'carts', 'HGETALL', now + 1, 2)
      )
      const stock = request(
        self,
        'inventory',
        'POST /reservations',
        cart.end,
        (service, now) => {
          const locked = query(
            service,
            'postgresql',
            'inventory-db',
            'UPDATE stock',
            now + 1,
            14
          )
          // Unrelated background noise: a few reservations lose a race.
          return random() < 0.004
            ? {
                end: locked.end + 2,
                failed: true,
                message: 'Deadlock detected'
              }
            : locked
        }
      )
      if (stock.failed) {
        return {
          end: stock.end + 2,
          failed: true,
          message: 'Could not reserve stock'
        }
      }
      const paid = charge(self, stock.end, incident)
      if (paid.failed) {
        return {
          end: paid.end + 2,
          failed: true,
          status: BAD_GATEWAY,
          message: 'Payment failed'
        }
      }
      return request(
        self,
        'orders',
        'POST /orders',
        paid.end,
        (orders, now) => {
          const saved = query(
            orders,
            'postgresql',
            'orders-db',
            'INSERT orders',
            now + 2,
            9
          )
          const topic = 'order-placed'
          const producer = { service: 'orders', spanId: hex(16) }
          const sent = { end: saved.end + around(3) }
          record(
            'orders',
            {
              spanId: producer.spanId,
              parentSpanId: orders.spanId,
              name: `send ${topic}`,
              kind: 4
            },
            saved.end,
            sent,
            { 'messaging.system': 'kafka', 'messaging.destination.name': topic }
          )
          consume(
            producer,
            'shipping',
            topic,
            sent.end + around(40),
            (shipping, later) =>
              query(
                shipping,
                'postgresql',
                'orders-db',
                'SELECT orders',
                later + 2,
                7
              )
          )
          consume(
            producer,
            'notifications',
            topic,
            sent.end + around(60),
            (mail, later) =>
              external(mail, 'mail.example', 'POST /messages', later + 3, {
                end: later + 3 + around(140),
                status: 202
              })
          )
          return { end: sent.end + 2 }
        }
      )
    })
  }

  function browse(from: Parent, start: number) {
    return request(from, 'catalog', 'GET /products', start, (catalog, at) => {
      const cached = query(
        catalog,
        'redis',
        'product-cache',
        'MGET',
        at + 1,
        1.5
      )
      if (random() < 0.7) return { end: cached.end + 3 }
      return query(
        catalog,
        'postgresql',
        'catalog-db',
        'SELECT products',
        cached.end,
        22
      )
    })
  }

  for (
    let time = sampleStart;
    time < sampleEnd;
    time += -Math.log(1 - random()) * 1500
  ) {
    const incident = time >= incidentStart
    traceId = hex(32)
    const buying = random() < 0.35
    const page = buying ? 'POST /checkout' : 'GET /products'
    const browser = { service: 'storefront', spanId: hex(16) }
    const result = request(
      browser,
      'api-gateway',
      page,
      time + 2,
      (gateway, at) => {
        if (!buying) return browse(gateway, at + 1)
        return checkout(gateway, verify(gateway, at + 1).end, incident)
      }
    )
    record(
      'storefront',
      { spanId: browser.spanId, name: page, kind: 2 },
      time,
      { ...result, end: result.end + around(8) },
      {
        'http.request.method': page.split(' ')[0] ?? 'GET',
        'http.response.status_code': result.status ?? 200
      }
    )
  }

  return {
    resourceSpans: [...spans].map(([service, list]) => ({
      resource: { attributes: attributes({ 'service.name': service }) },
      scopeSpans: [{ scope: { name: 'sample' }, spans: list }]
    }))
  }
}

function attributes(values: Values): OtlpAttribute[] {
  return Object.entries(values).map(([key, value]) => ({
    key,
    value:
      typeof value === 'number'
        ? { intValue: String(value) }
        : { stringValue: value }
  }))
}

function nanos(ms: number): string {
  return String(BigInt(Math.round(ms * 1000)) * 1000n)
}

/** Mulberry32: small, seeded, good enough for sample data. */
function createRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
