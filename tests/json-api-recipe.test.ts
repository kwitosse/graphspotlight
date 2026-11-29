import { describe, expect, it, vi } from 'vitest'
import { createGraphStore, GraphError } from '@graphspotlight/core'
import {
  ApiGraphError,
  loadApiGraph,
  mapPage
} from '../docs/recipes/json-api-graph.js'

const pages: Record<string, unknown> = {
  'https://api.example.test/catalog': {
    services: [
      { id: 'api', name: 'API', team: 'core' },
      { id: 'worker', name: 'Worker' }
    ],
    links: [{ id: 'l1', from: 'api', to: 'worker', kind: 'calls' }],
    next: '/catalog?page=2'
  },
  'https://api.example.test/catalog?page=2': {
    services: [{ id: 'db', name: 'Database' }],
    links: [
      { id: 'l2', from: 'worker', to: 'db', kind: 'publishes' },
      { id: 'l3', from: 'db', to: 'api', kind: 'peer' }
    ],
    next: null
  }
}

function fakeFetch(overrides: Record<string, unknown> = {}) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = String(input)
    const body = href in overrides ? overrides[href] : pages[href]
    return new Response(JSON.stringify(body ?? {}), {
      status: body === undefined ? 404 : 200,
      headers: init?.headers
    })
  })
}

describe('JSON API → RawGraph recipe', () => {
  it('collects every page, keeps auth in the app and maps direction', async () => {
    const fetch = fakeFetch()
    const graph = await loadApiGraph({
      url: 'https://api.example.test/catalog',
      fetch,
      headers: { authorization: 'Bearer test' }
    })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(
      new Headers(fetch.mock.calls[1]![1]!.headers).get('authorization')
    ).toBe('Bearer test')
    expect(graph.nodes.map((node) => node.id)).toEqual(['api', 'worker', 'db'])
    expect(
      graph.edges!.map(({ id, directed, label }) => ({ id, directed, label }))
    ).toEqual([
      { id: 'l1', directed: true, label: 'calls' },
      { id: 'l2', directed: true, label: 'publishes' },
      { id: 'l3', directed: false, label: 'peer' }
    ])
    expect(graph.nodes[0]!.data).toEqual({
      id: 'api',
      name: 'API',
      team: 'core'
    })
    const snapshot = createGraphStore(graph).snapshot()
    expect(snapshot.edges.find((edge) => edge.id === 'l3')!.directed).toBe(
      false
    )
  })

  it('rejects a bad page before building any graph', async () => {
    const fetch = fakeFetch({
      'https://api.example.test/catalog?page=2': {
        services: [{ id: 'db' }],
        next: null
      }
    })
    await expect(
      loadApiGraph({ url: 'https://api.example.test/catalog', fetch })
    ).rejects.toThrow(
      new ApiGraphError('services[0].name must be a nonempty string.', 2)
    )
    expect(() =>
      mapPage({
        services: [],
        links: [{ id: 'x', from: 'a', to: 'b', kind: 'uses' }]
      })
    ).toThrow('links[0].kind must be calls, publishes or peer.')
  })

  it('surfaces core validation for dangling links and HTTP failures', async () => {
    const dangling = fakeFetch({
      'https://api.example.test/catalog?page=2': {
        services: [],
        links: [{ id: 'l9', from: 'worker', to: 'gone', kind: 'calls' }],
        next: null
      }
    })
    const failure = await loadApiGraph({
      url: 'https://api.example.test/catalog',
      fetch: dangling
    }).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(GraphError)
    expect((failure as GraphError).issues[0]).toMatchObject({
      code: 'MISSING_EDGE_TARGET',
      itemId: 'l9'
    })
    await expect(
      loadApiGraph({
        url: 'https://api.example.test/missing',
        fetch: fakeFetch()
      })
    ).rejects.toThrow('Page 1: HTTP 404')
  })

  it('bounds pagination loops and record counts', async () => {
    const loop = fakeFetch({
      'https://api.example.test/catalog?page=2': {
        services: [],
        next: 'https://api.example.test/catalog'
      }
    })
    await expect(
      loadApiGraph({ url: 'https://api.example.test/catalog', fetch: loop })
    ).rejects.toThrow('Page 3: next repeats')
    await expect(
      loadApiGraph({
        url: 'https://api.example.test/catalog',
        fetch: fakeFetch(),
        maxPages: 1
      })
    ).rejects.toThrow('Page 2: more than 1 pages.')
    await expect(
      loadApiGraph({
        url: 'https://api.example.test/catalog',
        fetch: fakeFetch(),
        maxRecords: 2
      })
    ).rejects.toThrow('Page 1: more than 2 records.')
  })
})
