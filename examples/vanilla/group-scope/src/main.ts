import {
  createGraphEngine,
  createGroupBackgroundLayer
} from '@graphspotlight/engine'
import { createViewport } from '@graphspotlight/renderer'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import {
  createGroupScopeController,
  type GroupScopeState
} from '../../../shared/group-scope.js'
import {
  groupScopeFilterOptions,
  groupScopeGraph,
  groupScopeGroups,
  groupScopeTheme,
  hideDeprecatedFilter,
  type ScopeService
} from '../../../shared/group-scope-data.js'
import {
  attachGroupScopeInput,
  describeBoundaryEdge
} from '../../../shared/group-scope-demo.js'
import '../../../shared/group-scope.css'
import '../../../shared/plain-frame.css'

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T
const surface = el('graph')
const status = el('status')
const renderer = new DemoShellRenderer<ScopeService, unknown>({
  labels: { minZoom: 0.2 }
})
const engine = createGraphEngine<ScopeService, unknown>({
  graph: groupScopeGraph(),
  renderer,
  theme: groupScopeTheme,
  viewFilters: [hideDeprecatedFilter],
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight
  })
})
// The Storybook frame opens with every team closed and without group boxes.
const embedded = document.documentElement.dataset.storybookEmbed !== undefined
if (!embedded)
  renderer.addLayer(
    createGroupBackgroundLayer({ snapshot: () => engine.viewSnapshot() })
  )
engine.mount(surface)
engine.setViewGroups({
  groups: groupScopeGroups,
  collapsedGroupIds: embedded
    ? ['payments', 'identity', 'data', 'storefront', 'operations']
    : ['platform', 'storefront']
})
const margin = surface.clientWidth < 500 ? 45 : 80
const bounds = engine.store.getBounds()
if (bounds)
  engine.zoomToRectangle({
    minX: bounds.minX - margin,
    minY: bounds.minY - margin,
    maxX: bounds.maxX + margin,
    maxY: bounds.maxY + margin
  })
const scope = createGroupScopeController(engine, {
  groups: groupScopeGroups,
  savedView: groupScopeFilterOptions
})
const labels = new Map(
  engine.snapshot().nodes.map((node) => [node.key, node.label ?? node.key])
)
const item = (child: Node) => {
  const li = document.createElement('li')
  li.append(child)
  return li
}
const button = (text: string, onClick: () => void) => {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = text
  element.addEventListener('click', onClick)
  return element
}
const announce = (message: string) => {
  status.textContent = message
}

function render(state: GroupScopeState): void {
  const list = document.createElement('ol')
  list.append(
    item(
      state.scope === null
        ? Object.assign(document.createElement('span'), {
            textContent: 'Overview'
          })
        : button('Overview', () => scope.goTo(null))
    )
  )
  state.path.forEach((crumb, index) => {
    const last = index === state.path.length - 1
    list.append(
      item(
        last
          ? Object.assign(document.createElement('span'), {
              textContent: crumb.label
            })
          : button(crumb.label, () => scope.goTo(crumb.groupId))
      )
    )
  })
  list.lastElementChild!.firstElementChild!.setAttribute(
    'aria-current',
    'location'
  )
  el('breadcrumb').replaceChildren(list)
  el<HTMLButtonElement>('back').disabled = state.depth === 0

  el('children').replaceChildren(
    ...(state.children.length
      ? state.children.map((child) =>
          item(
            button(
              `Open ${child.label} (${child.visibleMemberCount} of ${child.memberCount} visible)`,
              () => scope.enter(child.groupId)
            )
          )
        )
      : [item(document.createTextNode('No sub-groups.'))])
  )
  const members =
    state.scope === null
      ? engine
          .viewSnapshot()
          .nodes.filter(
            (_node, index) =>
              engine.viewSnapshot().provenance.nodes[index]?.kind !== 'group'
          )
      : engine
          .viewSnapshot()
          .nodes.filter((node) => state.visibleMemberIds.includes(node.id))
  el('members').replaceChildren(
    ...(members.length
      ? members.map((node) =>
          item(document.createTextNode(node.label ?? String(node.id)))
        )
      : [item(document.createTextNode(state.message))])
  )
  el('boundary').replaceChildren(
    ...(state.scope === null
      ? [item(document.createTextNode('Open a group to list them.'))]
      : state.boundaryEdges.length
        ? state.boundaryEdges.map((edge) =>
            item(document.createTextNode(describeBoundaryEdge(edge, labels)))
          )
        : [item(document.createTextNode('None visible with current filters.'))])
  )
  const hiding = engine
    .getViewConfiguration()
    .filters.some((filter) => filter.id === hideDeprecatedFilter.id)
  el('deprecated').setAttribute('aria-pressed', String(hiding))
  status.replaceChildren(
    document.createTextNode(state.message),
    ...state.notices.map((notice) =>
      Object.assign(document.createElement('p'), {
        className: 'scope-notice',
        textContent: notice
      })
    )
  )
  surface.dataset.scope = state.scope?.groupId ?? ''
  surface.dataset.scopeStatus = state.status
}

const stopInput = attachGroupScopeInput(surface, engine, scope, announce)
const unsubscribe = scope.subscribe(render)
render(scope.getState())

let saved: unknown = null
el('back').addEventListener('click', () => scope.back())
el('deprecated').addEventListener('click', () => {
  const hiding = engine
    .getViewConfiguration()
    .filters.some((filter) => filter.id === hideDeprecatedFilter.id)
  scope.setUserFilters(hiding ? [] : [hideDeprecatedFilter])
})
el('save').addEventListener('click', () => {
  saved = JSON.parse(JSON.stringify(scope.capture()))
  el<HTMLButtonElement>('restore').disabled = false
  announce('Navigation saved as JSON.')
})
el('restore').addEventListener('click', () => {
  if (saved !== null) scope.restore(saved)
})
el('reload').addEventListener('click', () => {
  scope.setGroups(groupScopeGroups.filter((group) => group.id !== 'payments'))
  el<HTMLButtonElement>('reload').disabled = true
})
window.addEventListener(
  'pagehide',
  () => {
    unsubscribe()
    stopInput()
    scope.dispose()
    engine.destroy()
  },
  { once: true }
)
