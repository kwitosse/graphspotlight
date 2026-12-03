import type { GraphId } from '@graphspotlight/core'
import type { GeoCluster } from './maplibre-cluster.js'
import type { GeoAdapterState, MapLibreAdapter } from './maplibre-types.js'

export interface GeoClusterListOptions {
  readonly adapter: Pick<MapLibreAdapter, 'getState' | 'subscribe'>
  /** Source ID selected explicitly from the member list. */
  readonly onSelect: (nodeId: GraphId) => void
}

export interface GeoClusterListHandle {
  /** Open a cluster from the current presentation, for example from onClusterClick. */
  open(cluster: GeoCluster): boolean
  dispose(): void
}

const pageSize = 12

function sameMembers(previous: GeoCluster, next: GeoCluster) {
  return (
    previous.id === next.id &&
    previous.members.length === next.members.length &&
    previous.members.every((id, index) => id === next.members[index])
  )
}

/** Add a bounded native button list for opening geographic clusters and selecting members. */
export function attachGeoClusterList(
  container: HTMLElement,
  { adapter, onSelect }: GeoClusterListOptions
): GeoClusterListHandle {
  const document = container.ownerDocument,
    root = document.createElement('section'),
    status = document.createElement('p'),
    list = document.createElement('ul'),
    controls = document.createElement('div')
  const button = (label: string, action: string) => {
    const element = document.createElement('button')
    element.type = 'button'
    element.textContent = label
    element.dataset.action = action
    return element
  }
  const back = button('Back to location groups', 'back'),
    previous = button('Previous page', 'previous'),
    next = button('Next page', 'next')
  root.tabIndex = -1
  root.setAttribute('aria-label', 'Map location groups')
  status.setAttribute('role', 'status')
  controls.append(back, previous, next)
  root.append(status, list, controls)

  let disposed = false,
    opened: GeoCluster | null = null,
    shownGroups: readonly GeoCluster[] = [],
    groupPage = 0,
    memberPage = 0,
    signature = ''

  const currentCluster = (state: GeoAdapterState, cluster: GeoCluster) =>
    state.status === 'ready'
      ? state.clusters.find((item) => sameMembers(cluster, item))
      : undefined

  function render(state: GeoAdapterState, moveFocus = false) {
    if (disposed) return
    const waiting = state.status === 'waiting'
    root.setAttribute('aria-busy', String(waiting))
    // Keep the focused button in place between the invalidation and the next frame.
    if (waiting) return

    const stale = opened && !currentCluster(state, opened)
    if (stale) opened = null
    const clusters = state.status === 'ready' ? state.clusters : [],
      total = opened?.count ?? clusters.length,
      lastPage = Math.max(0, Math.ceil(total / pageSize) - 1)
    if (opened) memberPage = Math.max(0, Math.min(memberPage, lastPage))
    else groupPage = Math.max(0, Math.min(groupPage, lastPage))
    const page = opened ? memberPage : groupPage,
      offset = page * pageSize
    shownGroups = opened ? [] : clusters.slice(offset, offset + pageSize)
    const labels = opened
        ? opened.members.slice(offset, offset + pageSize).map((id) => ({
            key: id,
            text: `Select location ${JSON.stringify(id)}`
          }))
        : shownGroups.map((cluster) => ({
            key: cluster.id,
            text: `Open group of ${cluster.count}: ${JSON.stringify(cluster.members[0])}`
          })),
      message =
        state.status === 'error'
          ? 'Map location groups are unavailable.'
          : stale
            ? 'That location group changed. Choose a current group.'
            : total === 0
              ? 'No location groups.'
              : `${opened ? 'Locations' : 'Location groups'} ${offset + 1}–${offset + labels.length} of ${total}.`,
      nextSignature = JSON.stringify([opened?.id, page, labels]),
      active = document.activeElement,
      ownedFocus = root.contains(active)

    if (status.textContent !== message) status.textContent = message
    back.hidden = !opened
    previous.hidden = page === 0
    next.hidden = page >= lastPage
    if (signature !== nextSignature) {
      signature = nextSignature
      list.replaceChildren(
        ...labels.map(({ text }, index) => {
          const row = document.createElement('li')
          row.append(button(text, String(index)))
          return row
        })
      )
    }
    if (
      moveFocus ||
      (ownedFocus && (!active?.isConnected || (active as HTMLElement).hidden))
    ) {
      const target = list.querySelector('button') ?? root
      target.focus({ preventScroll: true })
    }
  }

  function open(cluster: GeoCluster) {
    if (disposed) return false
    const state = adapter.getState(),
      current = currentCluster(state, cluster)
    if (!current) return false
    opened = current
    memberPage = 0
    render(state, true)
    return true
  }

  function click(event: MouseEvent) {
    const action = (event.target as Element | null)?.closest('button')?.dataset
      .action
    if (disposed || action === undefined) return
    const state = adapter.getState()
    if (state.status !== 'ready') return
    if (opened && !currentCluster(state, opened)) return
    if (action === 'back') opened = null
    else if (action === 'previous' || action === 'next') {
      const delta = action === 'previous' ? -1 : 1
      if (opened) memberPage += delta
      else groupPage += delta
    } else {
      const index = Number(action)
      if (opened) {
        const member = opened.members[memberPage * pageSize + index]
        if (member !== undefined) onSelect(member)
      } else {
        const cluster = shownGroups[index]
        if (cluster) open(cluster)
      }
      return
    }
    render(state, true)
  }

  const off = adapter.subscribe((state) => render(state))
  root.addEventListener('click', click)
  container.append(root)
  render(adapter.getState())
  return {
    open,
    dispose() {
      if (disposed) return
      disposed = true
      off()
      root.removeEventListener('click', click)
      opened = null
      shownGroups = []
      root.remove()
    }
  }
}
