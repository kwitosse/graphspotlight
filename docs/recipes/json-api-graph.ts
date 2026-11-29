import { createRawGraphFromRecords, type RawGraph } from '@graphspotlight/core'

/**
 * Recipe: map a paginated JSON API response onto one validated RawGraph.
 *
 * The response shape below is an example service catalog. Replace the
 * interfaces and the `mapPage` checks with your API's own fields; the
 * boundaries stay the same:
 * - the application owns fetch, authentication, retries and caching;
 * - every page is read and checked before any graph is built;
 * - `createRawGraphFromRecords` validates the complete graph once, so a bad
 *   page or a dangling link never yields a partial graph.
 */
export interface ServiceRecord {
  readonly id: string
  readonly name: string
  readonly team?: string
}

export interface LinkRecord {
  readonly id: string
  readonly from: string
  readonly to: string
  /** `peer` links have no direction; everything else points from → to. */
  readonly kind: 'calls' | 'publishes' | 'peer'
}

export interface CatalogPage {
  readonly services: readonly ServiceRecord[]
  readonly links: readonly LinkRecord[]
  /** Absolute or relative URL of the next page, or null on the last page. */
  readonly next: string | null
}

export interface LoadApiGraphOptions {
  /** First page. */
  readonly url: string | URL
  /** Defaults to globalThis.fetch; pass an authenticated wrapper if needed. */
  readonly fetch?: typeof globalThis.fetch
  /** Sent with every request, e.g. `{ authorization: 'Bearer …' }`. */
  readonly headers?: HeadersInit
  readonly signal?: AbortSignal
  /** Stops runaway pagination. Defaults to 20. */
  readonly maxPages?: number
  /** Upper bound for services plus links across all pages. Defaults to 20,000. */
  readonly maxRecords?: number
}

export class ApiGraphError extends Error {
  constructor(
    message: string,
    readonly page: number
  ) {
    super(`Page ${page}: ${message}`)
    this.name = 'ApiGraphError'
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function text(
  record: Record<string, unknown>,
  field: string,
  where: string,
  page: number,
  optional = false
): string | undefined {
  const value = record[field]
  if (value === undefined && optional) return undefined
  if (typeof value !== 'string' || !value.trim())
    throw new ApiGraphError(
      `${where}.${field} must be a nonempty string.`,
      page
    )
  return value
}

/** Check one decoded page. Exported so it can run on cached or fixture JSON. */
export function mapPage(body: unknown, page = 1): CatalogPage {
  if (!isObject(body) || !Array.isArray(body.services))
    throw new ApiGraphError('expected an object with a services array.', page)
  const rawLinks = body.links ?? []
  if (!Array.isArray(rawLinks))
    throw new ApiGraphError('links must be an array.', page)
  if (
    body.next !== undefined &&
    body.next !== null &&
    typeof body.next !== 'string'
  )
    throw new ApiGraphError('next must be a string or null.', page)
  const services = body.services.map((item: unknown, index): ServiceRecord => {
    const where = `services[${index}]`
    if (!isObject(item))
      throw new ApiGraphError(`${where} must be an object.`, page)
    const team = text(item, 'team', where, page, true)
    return {
      id: text(item, 'id', where, page)!,
      name: text(item, 'name', where, page)!,
      ...(team === undefined ? {} : { team })
    }
  })
  const links = rawLinks.map((item: unknown, index): LinkRecord => {
    const where = `links[${index}]`
    if (!isObject(item))
      throw new ApiGraphError(`${where} must be an object.`, page)
    const kind = item.kind
    if (kind !== 'calls' && kind !== 'publishes' && kind !== 'peer')
      throw new ApiGraphError(
        `${where}.kind must be calls, publishes or peer.`,
        page
      )
    return {
      id: text(item, 'id', where, page)!,
      from: text(item, 'from', where, page)!,
      to: text(item, 'to', where, page)!,
      kind
    }
  })
  return {
    services,
    links,
    next: (body.next as string | null | undefined) ?? null
  }
}

/** Build one RawGraph from already checked records; throws GraphError on graph issues. */
export function catalogToGraph(
  services: readonly ServiceRecord[],
  links: readonly LinkRecord[]
): RawGraph<ServiceRecord, LinkRecord> {
  return createRawGraphFromRecords({
    nodes: services,
    node: { id: (s) => s.id, label: (s) => s.name, data: (s) => s },
    edges: links,
    edge: {
      id: (l) => l.id,
      source: (l) => l.from,
      target: (l) => l.to,
      label: (l) => l.kind,
      directed: (l) => l.kind !== 'peer',
      data: (l) => l
    }
  })
}

/** Fetch every page, then validate and return one complete graph. */
export async function loadApiGraph(
  options: LoadApiGraphOptions
): Promise<RawGraph<ServiceRecord, LinkRecord>> {
  const request = options.fetch ?? globalThis.fetch
  const maxPages = options.maxPages ?? 20
  const maxRecords = options.maxRecords ?? 20_000
  const services: ServiceRecord[] = []
  const links: LinkRecord[] = []
  const seen = new Set<string>()
  // Relative first-page URLs resolve against the page in browsers.
  const base = typeof location === 'undefined' ? undefined : location.href
  let url: URL | null = new URL(options.url, base)
  for (let page = 1; url !== null; page++) {
    if (page > maxPages)
      throw new ApiGraphError(`more than ${maxPages} pages.`, page)
    if (seen.has(url.href))
      throw new ApiGraphError(`next repeats ${url.href}.`, page)
    seen.add(url.href)
    const response = await request(url, {
      headers: options.headers,
      signal: options.signal
    })
    if (!response.ok)
      throw new ApiGraphError(`HTTP ${response.status} from ${url.href}.`, page)
    const result = mapPage(await response.json(), page)
    services.push(...result.services)
    links.push(...result.links)
    if (services.length + links.length > maxRecords)
      throw new ApiGraphError(`more than ${maxRecords} records.`, page)
    url = result.next === null ? null : new URL(result.next, url)
  }
  return catalogToGraph(services, links)
}
