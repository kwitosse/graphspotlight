import { Window } from 'happy-dom'
import { expect, it, vi } from 'vitest'
import {
  attachGeoClusterList,
  type GeoAdapterState,
  type GeoCluster
} from '@graphspotlight/adapter-maplibre/maplibre'

function cluster(members: GeoCluster['members']): GeoCluster {
  return {
    id: 'dock',
    count: members.length,
    members,
    memberKeys: members.map(String),
    spiderfied: false,
    anchor: { longitude: 0, latitude: 0 },
    bounds: { west: 0, east: 0, south: 0, north: 0 }
  }
}

it('keeps keyboard focus across waiting frames and rejects a group with changed source membership', () => {
  const window = new Window(),
    container = window.document.createElement('div'),
    select = vi.fn(),
    listeners = new Set<(state: GeoAdapterState) => void>(),
    original = cluster([0, 'port-b']),
    changed = cluster([0, 'port-c'])
  let state = { status: 'ready', clusters: [original] } as GeoAdapterState
  const publish = (
    status: GeoAdapterState['status'],
    clusters: readonly GeoCluster[]
  ) => {
    state = { ...state, status, clusters }
    for (const listener of listeners) listener(state)
  }
  window.document.body.append(container)
  const list = attachGeoClusterList(container as unknown as HTMLElement, {
    adapter: {
      getState: () => state,
      subscribe(listener) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }
    },
    onSelect: select
  })
  expect(list.open(original)).toBe(true)
  const button = container.querySelector('ul button')!
  expect(window.document.activeElement).toBe(button)
  publish('waiting', [])
  expect(window.document.activeElement).toBe(button)
  button.click()
  expect(select).not.toHaveBeenCalled()
  publish('ready', [cluster([0, 'port-b'])])
  expect(window.document.activeElement).toBe(button)
  button.click()
  expect(select).toHaveBeenCalledOnce()
  expect(select).toHaveBeenCalledWith(0)

  publish('ready', [changed])
  expect(list.open(original)).toBe(false)
  expect(window.document.activeElement?.textContent).toBe('Open group of 2: 0')
  expect(list.open(changed)).toBe(true)
  const retained = container.querySelector('ul button')!
  list.dispose()
  list.dispose()
  retained.click()
  expect(select).toHaveBeenCalledTimes(1)
  expect(listeners.size).toBe(0)
  expect(container.children).toHaveLength(0)
  expect(list.open(changed)).toBe(false)
})
