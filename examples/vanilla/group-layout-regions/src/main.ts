import {
  createGraphEngine,
  createGroupBackgroundLayer,
  createLocalGroupLayoutController
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  type GraphLayerHandle
} from '@graphspotlight/renderer'
import {
  contains,
  frameBody,
  graph,
  groupScene,
  makeLayout,
  overlap,
  type Box,
  type LayoutMode
} from './scene.js'

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T
const surface = byId('graph')
const status = byId('layout-status')
const selection = byId('selection')
const output = byId('evidence')
const reopen = byId<HTMLButtonElement>('reopen')
const arrange = byId<HTMLButtonElement>('arrange')
const compare = byId<HTMLButtonElement>('compare')
const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  graph,
  renderer,
  theme: { backgroundColor: '#f7fbff', node: { fill: '#176784' } }
})
engine.mount(surface)
const detachInput = attachGraphInput(surface, engine, renderer, {
  onClick(pick) {
    if (pick?.type === 'node') selection.textContent = `Node ${pick.node.label}`
  }
})

const layers: GraphLayerHandle[] = []
let local: ReturnType<typeof createLocalGroupLayoutController> | undefined
let selected: string | undefined

function showFrames(scenario: ReturnType<typeof groupScene>) {
  local?.dispose()
  local = createLocalGroupLayoutController(engine, { groups: scenario.regions })
  for (const layer of layers.splice(0)) layer.dispose()

  // Each outline comes from the existing Canvas group-background layer. Its
  // public SVG primitives give the HTML overlay those same world rectangles.
  const backgrounds = scenario.groups.map((group) => ({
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
  }))
  for (const { canvas } of backgrounds) layers.push(renderer.addLayer(canvas))

  const controls = new Map<
    string,
    { frame: HTMLElement; header: HTMLButtonElement }
  >()
  layers.push(
    renderer.addLayer({
      id: 'group-frame-controls',
      type: 'html',
      mount(root, scope) {
        for (const { group } of backgrounds) {
          const frame = document.createElement('div')
          frame.className = 'frame'
          frame.dataset.groupId = group.id
          const header = document.createElement('button')
          header.type = 'button'
          header.textContent = group.label ?? group.id
          header.setAttribute('aria-pressed', 'false')
          const selectGroup = () => {
            selected = group.id
            selection.textContent = `Group ${group.label ?? group.id}`
            reopen.disabled = false
            for (const [id, { header }] of controls)
              header.setAttribute('aria-pressed', String(id === selected))
          }
          header.addEventListener('click', selectGroup, {
            signal: scope.signal
          })
          frame.append(header)
          for (const side of ['top', 'right', 'bottom', 'left']) {
            const edge = document.createElement('span')
            edge.className = 'frame-edge'
            edge.dataset.side = side
            edge.setAttribute('aria-hidden', 'true')
            edge.addEventListener('click', selectGroup, {
              signal: scope.signal
            })
            frame.append(edge)
          }
          root.append(frame)
          controls.set(group.id, { frame, header })
        }
        scope.onCleanup(() => controls.clear())
      },
      update(_root, context) {
        const view = engine.viewSnapshot()
        const frames: (Box & {
          id: string
          parentId?: string
          members: number
          contained: number
          inRegion: boolean
        })[] = []
        for (const { group, canvas } of backgrounds) {
          const rect = canvas.svg?.(context)[0]
          const control = controls.get(group.id)!
          control.frame.hidden = rect?.type !== 'rect'
          if (rect?.type !== 'rect') continue
          const box = {
            minX: rect.x,
            minY: rect.y,
            maxX: rect.x + rect.width,
            maxY: rect.y + rect.height
          }
          const origin = context.worldToScreen({ x: box.minX, y: box.minY })
          Object.assign(control.frame.style, {
            left: `${origin.x}px`,
            top: `${origin.y}px`,
            width: `${rect.width * context.viewport.zoom}px`,
            height: `${rect.height * context.viewport.zoom}px`
          })
          const keys = new Set(
            view.groups?.find(({ id }) => id === group.id)?.visibleNodeKeys
          )
          const members = context.snapshot.nodes.filter((node) =>
            keys.has(node.key)
          )
          frames.push({
            id: group.id,
            ...(group.parentId ? { parentId: group.parentId } : {}),
            ...box,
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
        const text = JSON.stringify(
          {
            nodes: context.snapshot.nodes.map(({ id, position, size }) => ({
              id,
              screen: context.worldToScreen(position),
              width: size.width * context.viewport.zoom,
              height: size.height * context.viewport.zoom
            })),
            collisions,
            frames,
            nested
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
  arrange.disabled = compare.disabled = reopen.disabled = true
  try {
    const mode = byId<HTMLSelectElement>('mode').value as LayoutMode
    const scenario = groupScene(byId<HTMLInputElement>('nested').checked)
    selected = undefined
    selection.textContent = 'No selection'
    engine.setViewGroups({ groups: scenario.groups })
    const result = await engine.startLayout(
      makeLayout(mode, scenario, useRegions),
      {
        measureNodes: {},
        fitToView: { padding: 65 }
      }
    ).finished
    showFrames(scenario)
    engine.render()
    status.textContent = `${result.layoutName} · ${result.appliedNodeCount} nodes`
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error)
  } finally {
    arrange.disabled = compare.disabled = false
  }
}

arrange.onclick = () => void apply(true)
compare.onclick = () => void apply(false)
reopen.onclick = async () => {
  if (!selected || !local) return
  const id = selected
  const owned = local
  reopen.disabled = arrange.disabled = compare.disabled = true
  try {
    owned.close(id)
    const result = await owned.open(id).finished
    status.textContent = `Reopened ${id} · ${result.reason ?? result.status}`
    engine.render()
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error)
  } finally {
    reopen.disabled = arrange.disabled = compare.disabled = false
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
