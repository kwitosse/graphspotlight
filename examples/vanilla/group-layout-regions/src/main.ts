import {
  createGraphEngine,
  createGroupBackgroundLayer,
  createLocalGroupLayoutController,
  groupViewNodeId
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  resolveEdgeGeometries,
  type EdgePathGeometry,
  type GraphLayerHandle
} from '@graphspotlight/renderer'
import {
  applyGroupScene,
  contains,
  frameBody,
  graph,
  groupScene,
  overlap,
  type Box,
  type GroupScene,
  type LayoutMode
} from './scene.js'

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T
const surface = byId('graph')
const status = byId('layout-status')
const selection = byId('selection')
const output = byId('evidence')
const headers = byId('group-headers')
const reopen = byId<HTMLButtonElement>('reopen')
const arrange = byId<HTMLButtonElement>('arrange')
const compare = byId<HTMLButtonElement>('compare')
const mode = byId<HTMLSelectElement>('mode')
const nested = byId<HTMLInputElement>('nested')
const fixtureOptions = new URLSearchParams(location.search)
const wideCards = fixtureOptions.get('wideCards') === '1'
const groupingFault = fixtureOptions.get('groupingFault')
const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  graph: {
    nodes: wideCards
      ? graph.nodes.map((node) => ({
          ...node,
          attributes: {
            ...node.attributes,
            'graphora:nodeSize': { width: 230, height: 34 }
          }
        }))
      : graph.nodes,
    edges:
      groupingFault === 'identity'
        ? graph.edges?.map((edge, index) =>
            index === 0
              ? { ...edge, id: groupViewNodeId('routing-relays') }
              : edge
          )
        : graph.edges
  },
  renderer,
  theme: { backgroundColor: '#f7fbff', node: { fill: '#176784' } }
})
if (wideCards) mode.value = 'hierarchical'
engine.mount(surface)

type Frame = Box & {
  id: string
  parentId?: string
  screen: Box
  members: number
  contained: number
  inRegion: boolean
}
const layers: GraphLayerHandle[] = []
const controls = new Map<string, HTMLButtonElement>()
let frames: readonly Frame[] = []
let local: ReturnType<typeof createLocalGroupLayoutController> | undefined
let selected: string | undefined
let committed: { mode: LayoutMode; nested: boolean } | undefined
let busy = false

function updateControls() {
  arrange.disabled = compare.disabled = mode.disabled = nested.disabled = busy
  reopen.disabled = busy || selected === undefined
  for (const [id, header] of controls) {
    header.disabled = busy
    header.setAttribute('aria-pressed', String(id === selected))
  }
}

function selectGroup(id: string) {
  const header = controls.get(id)
  if (busy || !header) return
  selected = id
  selection.textContent = `Group ${header.textContent}`
  selection.dataset.hitId = id
  updateControls()
}

function edgeSamples(geometry: EdgePathGeometry) {
  if (geometry.kind !== 'line' && geometry.kind !== 'quadratic')
    return [geometry.label]
  const { source, target } = geometry
  return [0.5, 0.35, 0.65, 0.2, 0.8].map((t) => {
    const u = 1 - t
    return geometry.kind === 'line'
      ? { x: u * source.x + t * target.x, y: u * source.y + t * target.y }
      : {
          x:
            u * u * source.x +
            2 * u * t * geometry.control.x +
            t * t * target.x,
          y:
            u * u * source.y + 2 * u * t * geometry.control.y + t * t * target.y
        }
  })
}

const detachInput = attachGraphInput(surface, engine, renderer, {
  onClick(pick) {
    if (busy || !pick) return
    if (pick.type === 'node' || pick.type === 'edge') {
      selected = undefined
      selection.textContent =
        pick.type === 'node' ? `Node ${pick.node.label}` : `Edge ${pick.edgeId}`
      selection.dataset.hitId = String(
        pick.type === 'node' ? pick.nodeId : pick.edgeId
      )
      updateControls()
      return
    }
    if (pick.type !== 'canvas') return
    const { x, y } = pick.screenPoint
    // A frame may claim only a click that graph input identified as blank.
    const frame = frames
      .filter(({ screen: { minX, minY, maxX, maxY } }) => {
        const padding = 4
        return (
          x >= minX - padding &&
          x <= maxX + padding &&
          y >= minY - padding &&
          y <= maxY + padding &&
          Math.min(
            Math.abs(x - minX),
            Math.abs(x - maxX),
            Math.abs(y - minY),
            Math.abs(y - maxY)
          ) <= padding
        )
      })
      .at(-1)
    if (frame) selectGroup(frame.id)
  }
})

function showFrames(scenario: GroupScene) {
  local?.dispose()
  local = createLocalGroupLayoutController(engine, { groups: scenario.regions })
  for (const layer of layers.splice(0)) layer.dispose()
  frames = []
  controls.clear()
  headers.replaceChildren()
  const backgrounds = scenario.groups.map((group) => {
    const header = document.createElement('button')
    header.type = 'button'
    header.textContent = group.label ?? group.id
    header.dataset.nested = String(group.parentId !== undefined)
    header.addEventListener('click', () => selectGroup(group.id))
    controls.set(group.id, header)
    headers.append(header)
    return {
      group,
      canvas: createGroupBackgroundLayer({
        id: `outline-${group.id}`,
        snapshot: () => {
          const view = engine.viewSnapshot()
          return {
            ...view,
            groups: view.groups?.filter(({ id }) => id === group.id)
          }
        },
        padding: scenario.framePadding(group.id),
        fill: group.parentId ? '#e4eef9' : '#eef5fa',
        stroke: group.parentId ? '#526c9b' : '#547b93'
      })
    }
  })
  updateControls()
  for (const { canvas } of backgrounds) layers.push(renderer.addLayer(canvas))

  layers.push(
    renderer.addLayer({
      id: 'group-frame-measurements',
      type: 'html',
      input: 'pass-through',
      mount() {},
      update(_root, context) {
        const view = engine.viewSnapshot()
        const visible: Frame[] = []
        for (const { group, canvas } of backgrounds) {
          const rect = canvas.svg?.(context)[0]
          if (rect?.type !== 'rect') continue
          const box = {
            minX: rect.x,
            minY: rect.y,
            maxX: rect.x + rect.width,
            maxY: rect.y + rect.height
          }
          const start = context.worldToScreen({ x: box.minX, y: box.minY })
          const end = context.worldToScreen({ x: box.maxX, y: box.maxY })
          const keys = new Set(
            view.groups?.find(({ id }) => id === group.id)?.visibleNodeKeys
          )
          const members = context.snapshot.nodes.filter((node) =>
            keys.has(node.key)
          )
          visible.push({
            id: group.id,
            ...(group.parentId ? { parentId: group.parentId } : {}),
            ...box,
            screen: { minX: start.x, minY: start.y, maxX: end.x, maxY: end.y },
            members: members.length,
            contained: members.filter((node) => contains(box, frameBody(node)))
              .length,
            inRegion: contains(
              scenario.regions.find(({ groupId }) => groupId === group.id)!
                .bounds,
              box
            )
          })
        }
        frames = visible
        const collisions = frames.flatMap((a, index) =>
          frames
            .slice(index + 1)
            .filter(
              (b) => a.parentId !== b.id && b.parentId !== a.id && overlap(a, b)
            )
            .map((b) => [a.id, b.id])
        )
        const nested = frames
          .filter((frame) => frame.parentId)
          .map((child) => {
            const parent = frames.find((frame) => frame.id === child.parentId)
            return {
              id: child.id,
              contained: parent !== undefined && contains(parent, child)
            }
          })
        const edges = [...resolveEdgeGeometries(context.snapshot)].map(
          ([id, geometry]) => ({
            id,
            samples: edgeSamples(geometry)
          })
        )
        const text = JSON.stringify(
          {
            nodes: context.snapshot.nodes.map(
              ({ id, label, position, size }) => ({
                id,
                label,
                position,
                screen: context.worldToScreen(position),
                width: size.width * context.viewport.zoom,
                height: size.height * context.viewport.zoom
              })
            ),
            edges,
            collisions,
            frames,
            nested,
            sourceVersion: engine.snapshot().version,
            viewport: context.viewport
          },
          null,
          2
        )
        if (output.textContent !== text) output.textContent = text
      }
    })
  )
}

async function apply(useRegions: boolean) {
  const focused = document.activeElement
  let rejected = false
  busy = true
  updateControls()
  try {
    const next = { mode: mode.value as LayoutMode, nested: nested.checked }
    const scenario = groupScene(next.nested)
    if (next.nested && groupingFault === 'member') {
      scenario.groups = scenario.groups.map((group) =>
        group.id === 'routing-relays'
          ? { ...group, nodeIds: [...(group.nodeIds ?? []), Number.NaN] }
          : group
      )
    }
    const result = await applyGroupScene(
      engine,
      next.mode,
      scenario,
      useRegions
    )
    committed = next
    selected = undefined
    selection.textContent = 'No selection'
    delete selection.dataset.hitId
    showFrames(scenario)
    engine.render()
    status.textContent = `${result.layoutName} · ${result.appliedNodeCount} nodes`
  } catch (error) {
    rejected = true
    if (committed) {
      mode.value = committed.mode
      nested.checked = committed.nested
    }
    status.textContent = error instanceof Error ? error.message : String(error)
  } finally {
    busy = false
    updateControls()
    if (
      rejected &&
      focused instanceof HTMLElement &&
      focused.isConnected &&
      document.activeElement === document.body
    )
      focused.focus({ preventScroll: true })
  }
}

arrange.onclick = () => void apply(true)
compare.onclick = () => void apply(false)
reopen.onclick = async () => {
  if (!selected || !local) return
  const id = selected
  const owned = local
  busy = true
  updateControls()
  try {
    owned.close(id)
    const result = await owned.open(id).finished
    status.textContent = `Reopened ${id} · ${result.reason ?? result.status}`
    engine.render()
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error)
  } finally {
    busy = false
    updateControls()
  }
}
window.addEventListener(
  'pagehide',
  () => {
    local?.dispose()
    detachInput()
    engine.destroy()
  },
  { once: true }
)
void apply(true)
