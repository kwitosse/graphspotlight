'use client'

import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  createForceLayout,
  type GraphLayout,
  type LayoutInput
} from '@graphspotlight/layouts'
import { Graph, GraphControls, type GraphRef } from '@graphspotlight/react'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  createAtlasTheme,
  fitWorldRectangle,
  type CanvasEdgeVisual,
  type CanvasEdgeVisualContext,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import './fraud-detection.css'

export interface Account {
  id: string
  name: string
  /** From 0 to 100. */
  risk: number
  openedAt: string
}

export interface AccountDetail {
  accountId: string
  kind: 'phone' | 'card' | 'address' | 'device'
  /** Accounts with the same value are connected. Never shown, so use a hash. */
  value: string
  /** The masked text to show, for example "•••• 4821". */
  label: string
}

export interface FraudDetectionProps {
  /** Your data. Keep both arrays stable, for example with `useMemo`. */
  accounts: readonly Account[]
  details: readonly AccountDetail[]
  theme?: 'light' | 'dark'
  onSelect?: (account: Account | undefined) => void
}

// Change the rules and the look here.
const HIGH_RISK = 70
const RING_SIZE = 3
/** The ring with the highest score comes first. */
const score = ({ accounts, details }: Group) =>
  highestRisk(accounts) + 10 * accounts.length + 10 * details.length
const SIZE = {
  account: { width: 112, height: 92 },
  detail: { width: 112, height: 62 },
  title: { width: 72, height: 26 }
}
const RADIUS = 25
const TILE = 34
const GAP = 48
const FONT = 'system-ui, sans-serif'
const LOOK = {
  light: {
    background: '#f7f9fd',
    card: '#ffffff',
    border: '#aab5ca',
    text: '#101932',
    muted: '#52607a',
    line: '#aab5ca',
    track: '#d5dceb',
    path: '#324fe5',
    high: '#c23b52',
    account: '#4a5fd9'
  },
  dark: {
    background: '#0d1426',
    card: '#17223a',
    border: '#56678a',
    text: '#f1f5fb',
    muted: '#b0bccf',
    line: '#56678a',
    track: '#33425f',
    path: '#9bb2ff',
    high: '#ff93a3',
    account: '#93a5ff'
  }
}
// Line icons on a field of 24 x 24.
const ICONS = {
  phone:
    'M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.500zM10.5 18.500h3',
  card: 'M4 5h16a1.5 1.5 0 0 1 1.5 1.500v11A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.500v-11A1.5 1.5 0 0 1 4 5zM2.5 9.500h19M6 15h4',
  address: 'M3 11.5 12 4l9 7.500M5.5 9.500V20h13V9.500M10 20v-5.500h4V20',
  device:
    'M5.5 5h13A1.5 1.5 0 0 1 20 6.500V16H4V6.500A1.5 1.5 0 0 1 5.5 5zM2 19.500h20'
}

interface SharedDetail extends Pick<AccountDetail, 'kind' | 'label'> {
  id: string
  accounts: Account[]
}
/** Accounts that are connected through shared details. */
interface Group {
  id: string
  name: string
  accounts: Account[]
  details: SharedDetail[]
}
type Item = { id: string; group: Group } & (
  | { type: 'title' }
  | { type: 'account'; account: Account }
  | { type: 'detail'; detail: SharedDetail }
)

export function FraudDetection({
  accounts,
  details,
  theme = 'light',
  onSelect
}: FraudDetectionProps) {
  const view = useRef<GraphRef<Item>>(null)
  const narrow = useNarrow()
  const [ownSelected, setSelected] = useState<string | null>()

  const groups = useMemo(
    () => findGroups(accounts, details),
    [accounts, details]
  )
  const graph = useMemo(() => toGraph(groups), [groups])
  const look = useMemo(() => createLook(theme), [theme])
  const rings = groups.filter(isRing)
  const left =
    accounts.length - groups.flatMap((group) => group.accounts).length
  const items = graph.nodes.map(({ data }) => data)

  // Phones start with the first ring, because all of them would be too small.
  const selected =
    ownSelected === undefined && narrow ? groups[0]?.id : ownSelected
  const item = items.find(({ id }) => id === selected)
  const near = item && neighborsOf(item)

  const select = (id: string | undefined) => {
    setSelected(id ?? null)
    const next = items.find((item) => item.id === id)
    onSelect?.(next?.type === 'account' ? next.account : undefined)
    if (next?.type === 'title') focus(next.group)
  }
  const focus = (group: Group) => {
    const engine = view.current?.getEngine()
    if (!engine) return
    const nodes = engine
      .snapshot()
      .nodes.filter(({ data }) => data?.group.id === group.id)
    const area = boxOf(
      nodes.map(({ data, position }) => ({
        ...(position ?? { x: 0, y: 0 }),
        ...SIZE[data!.type]
      }))
    )
    engine.animateViewport(
      fitWorldRectangle(engine.getViewport(), area, {
        padding: narrow ? 8 : 40,
        maxZoom: 1.25
      }),
      { durationMs: 350 }
    )
  }
  const showAll = () => {
    select(undefined)
    view.current?.fitToView(fit)
  }

  return (
    <div className="fraud-detection" data-theme={theme}>
      <div className="fraud-detection-main">
        <section className="fraud-detection-list" aria-label="Rings to review">
          <div className="fraud-detection-head">
            <h3>Rings to review</h3>
            <button type="button" onClick={showAll}>
              Show all
            </button>
          </div>
          <ol>
            {rings.map((ring) => {
              const risk = highestRisk(ring.accounts)
              return (
                <li key={ring.id}>
                  <button
                    type="button"
                    aria-pressed={item?.group === ring}
                    onClick={() => select(ring.id)}
                  >
                    <strong>{ring.name}</strong>
                    <span>{sizeOf(ring)}</span>
                    <span data-high={risk >= HIGH_RISK}>
                      Highest risk {risk}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </section>
        <Graph
          ref={view}
          className="fraud-detection-graph"
          ariaLabel="Accounts and the details they share"
          graph={graph}
          layout={narrow ? firstRingLayout : overviewLayout}
          fitToViewOnLayout={narrow ? fitFirstRing : fit}
          theme={look.theme}
          styleRules={look.styleRules}
          interactionStyles={look.interactionStyles}
          interactionStyleMode="replace"
          visuals={look.visuals}
          interactive={{ drag: false }}
          focusOnPointerDown={false}
          selection={{ selectedNodeIds: item ? [item.id] : [] }}
          onSelectionChange={({ selectedNodeIds }) =>
            select(selectedNodeIds[0]?.toString())
          }
          highlight={near}
        >
          {/* On phones, pinch to zoom. */}
          {!narrow && <GraphControls position="bottom-right" />}
        </Graph>
      </div>
      <p className="fraud-detection-text" aria-live="polite">
        {item
          ? describe(item, details)
          : `Select a ring or an account to see what is shared.${left > 0 ? ` Not drawn: ${count(left, 'account')} without shared details.` : ''}`}
      </p>
    </div>
  )
}

const fit = { padding: 24, extent: 'rendered', maxZoom: 1 } as const
const fitFirstRing = { padding: 8, maxZoom: 1.25 }

const highestRisk = (accounts: readonly Account[]) =>
  Math.max(...accounts.map(({ risk }) => risk))
const isRing = ({ accounts }: Group) => accounts.length >= RING_SIZE
const count = (value: number, word: string) =>
  `${value} ${word}${value === 1 ? '' : 's'}`
const sizeOf = ({ accounts, details }: Group) =>
  `${count(accounts.length, 'account')}, ${count(details.length, 'shared detail')}`
const list = (words: readonly string[]) =>
  words.join(', ').replace(/, ([^,]*)$/, ' and $1')

/** Finds accounts that are connected through shared details. */
function findGroups(
  accounts: readonly Account[],
  details: readonly AccountDetail[]
): Group[] {
  const byId = new Map(accounts.map((account) => [account.id, account]))
  const byValue = new Map<string, SharedDetail>()
  for (const { accountId, kind, value, label } of details) {
    const account = byId.get(accountId)
    if (!account) continue
    const id = `${kind}:${value}`
    const detail = byValue.get(id) ?? { id, kind, label, accounts: [] }
    if (!detail.accounts.includes(account)) detail.accounts.push(account)
    byValue.set(id, detail)
  }

  // Every shared detail joins the groups of its accounts into one.
  const joined = new Map<Account, Set<SharedDetail>>()
  for (const detail of byValue.values()) {
    if (detail.accounts.length < 2) continue
    const group = new Set([detail])
    for (const account of detail.accounts)
      for (const other of joined.get(account) ?? []) group.add(other)
    for (const { accounts } of group)
      for (const account of accounts) joined.set(account, group)
  }
  return [...new Set(joined.values())]
    .map((group): Group => {
      const details = [...group]
      const members = new Set(details.flatMap(({ accounts }) => accounts))
      const id = `group:${details[0]!.id}`
      return { id, name: 'Pair', accounts: [...members], details }
    })
    .sort(
      (a, b) => Number(isRing(b)) - Number(isRing(a)) || score(b) - score(a)
    )
    .map((group, index) =>
      isRing(group) ? { ...group, name: `Ring ${index + 1}` } : group
    )
}

const edgeId = (account: Account, detail: SharedDetail) =>
  `${account.id}|${detail.id}`

function toGraph(groups: readonly Group[]) {
  const node = (item: Item, label: string) => ({
    id: item.id,
    label,
    data: item,
    attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: SIZE[item.type] }
  })
  return {
    nodes: groups.flatMap((group) => [
      node({ type: 'title', id: group.id, group }, group.name),
      ...group.accounts.map((account) =>
        node(
          { type: 'account', id: `account:${account.id}`, group, account },
          `${account.name}, risk ${account.risk}`
        )
      ),
      ...group.details.map((detail) =>
        node(
          { type: 'detail', id: detail.id, group, detail },
          `Shared ${detail.kind} ${detail.label}`
        )
      )
    ]),
    edges: groups.flatMap(({ details }) =>
      details.flatMap((detail) =>
        detail.accounts.map((account) => ({
          id: edgeId(account, detail),
          source: `account:${account.id}`,
          target: detail.id
        }))
      )
    )
  }
}

/** A title stands for its group, an account for all it shares. */
function neighborsOf(item: Item) {
  const { group } = item
  const details =
    item.type === 'detail'
      ? [item.detail]
      : item.type === 'account'
        ? group.details.filter((detail) =>
            detail.accounts.includes(item.account)
          )
        : group.details
  return {
    highlightedNodeIds: [
      group.id,
      ...details.flatMap(({ id, accounts }) => [
        id,
        ...accounts.map((account) => `account:${account.id}`)
      ])
    ],
    highlightedEdgeIds: details.flatMap((detail) =>
      detail.accounts.map((account) => edgeId(account, detail))
    )
  }
}

function describe(item: Item, all: readonly AccountDetail[]) {
  const names = (accounts: readonly Account[]) =>
    list(accounts.map(({ name }) => name))
  if (item.type === 'title') {
    const { name, accounts, details } = item.group
    const shared = list(details.map(({ kind, label }) => `${kind} ${label}`))
    return `${name}: ${count(accounts.length, 'account')} connected through ${shared}.`
  }
  if (item.type === 'detail') {
    const { kind, label, accounts } = item.detail
    return `The ${kind} ${label} is used by ${names(accounts)}.`
  }
  const { account, group } = item
  const shared = group.details.filter(({ accounts }) =>
    accounts.includes(account)
  )
  const own = all.filter(
    ({ accountId, kind, value }) =>
      accountId === account.id &&
      !shared.some((detail) => detail.id === `${kind}:${value}`)
  )
  const sharedWith = shared.map(({ kind, label, accounts }) => {
    const others = accounts.filter((other) => other !== account)
    return `${kind} ${label} with ${names(others)}`
  })
  const notShared = own.map(({ kind, label }) => `${kind} ${label}`)
  return (
    `${account.name}, risk ${account.risk}, opened ${account.openedAt}. ` +
    `Shares ${sharedWith.join('; ')}.` +
    (own.length > 0 ? ` Not shared: ${list(notShared)}.` : '')
  )
}

interface Box {
  id?: string
  x: number
  y: number
  width: number
  height: number
}
const boxOf = (boxes: readonly Box[]) => ({
  minX: Math.min(...boxes.map(({ x, width }) => x - width / 2)),
  minY: Math.min(...boxes.map(({ y, height }) => y - height / 2)),
  maxX: Math.max(...boxes.map(({ x, width }) => x + width / 2)),
  maxY: Math.max(...boxes.map(({ y, height }) => y + height / 2))
})

const force = createForceLayout<Item>({
  linkDistance: 84,
  chargeStrength: -420,
  collisionRadius: 54,
  iterations: 300
})
const overviewLayout = createRingLayout('overview')
const firstRingLayout = createRingLayout('first-ring')

/**
 * Arranges every group on its own and puts the groups in rows. The camera
 * starts with the returned bounds: everything, or only the first ring.
 */
function createRingLayout(start: 'overview' | 'first-ring'): GraphLayout<Item> {
  return {
    name: `fraud-detection-${start}`,
    configurationKey: start,
    run(input) {
      const ids = [...new Set(input.nodes.map(({ data }) => data!.group.id))]
      const blocks = ids.map((id) => arrange(id, input))
      // Tries every number of groups in the first row.
      let rowWidth = 0
      const packed = blocks
        .map(({ bounds }) => inRows(blocks, (rowWidth += bounds.width + GAP)))
        .sort((a, b) => a.space - b.space)[0]
      const places = new Map(packed?.boxes.map((box) => [box.id, box]))
      const area = start === 'overview' ? packed : blocks[0]
      return {
        positions: input.nodes.map(({ id, key }) => {
          const { x, y } = places.get(String(id))!
          return { id, key, position: { x, y } }
        }),
        bounds: area?.bounds ?? null
      }
    }
  }
}

/** Places one group with its title. The top left corner is 0, 0. */
function arrange(groupId: string, input: LayoutInput<Item>) {
  const nodes = input.nodes.filter(
    ({ data }) => data!.group.id === groupId && data!.type !== 'title'
  )
  const keys = new Set(nodes.map(({ key }) => key))
  const edges = input.edges.filter(({ sourceKey }) => keys.has(sourceKey))
  // Starts from several orders and keeps the one with the shortest lines,
  // because crossed lines are longer.
  const { places } = [1, 3, 5, 7, 11, 13]
    .slice(0, nodes.length > 100 ? 1 : 6)
    .map((step) => {
      const order = nodes
        .map((node, index) => ({ node, rank: (index * step) % 17 }))
        .sort((a, b) => a.rank - b.rank)
        .map(({ node }) => node)
      const { positions } = force.run({ ...input, nodes: order, edges })
      const places = new Map(positions.map((item) => [item.key, item.position]))
      const length = edges.reduce((sum, { sourceKey, targetKey }) => {
        const [a, b] = [places.get(sourceKey)!, places.get(targetKey)!]
        return sum + Math.hypot(a.x - b.x, a.y - b.y)
      }, 0)
      return { places, length }
    })
    .sort((a, b) => a.length - b.length)[0]!

  const boxes = nodes.map(({ id, key, data }) => ({
    id: String(id),
    ...places.get(key)!,
    ...SIZE[data!.type]
  }))
  // Spread the group until no labels overlap.
  let spread = 1
  for (const [index, a] of boxes.entries())
    for (const b of boxes.slice(index + 1)) {
      const x = (a.width + b.width) / 2 / Math.abs(a.x - b.x)
      const y = (a.height + b.height) / 2 / Math.abs(a.y - b.y)
      spread = Math.max(spread, Math.min(x, y))
    }
  for (const box of boxes) [box.x, box.y] = [box.x * spread, box.y * spread]
  const { minX, minY } = boxOf(boxes)
  const { width, height } = SIZE.title
  boxes.push({
    id: groupId,
    x: minX + width / 2,
    y: minY - height / 2,
    ...SIZE.title
  })
  return moveTo(0, 0, boxes)
}

function moveTo(left: number, top: number, boxes: readonly Box[]) {
  const { minX, minY, maxX, maxY } = boxOf(boxes)
  return {
    boxes: boxes.map((box) => ({
      ...box,
      x: box.x - minX + left,
      y: box.y - minY + top
    })),
    bounds: boundsOf(maxX - minX, maxY - minY)
  }
}
const boundsOf = (width: number, height: number) => ({
  minX: 0,
  minY: 0,
  maxX: width,
  maxY: height,
  width,
  height
})

function inRows(blocks: readonly ReturnType<typeof moveTo>[], limit: number) {
  let [left, top, width, height] = [0, 0, 0, 0]
  const boxes = blocks.flatMap(({ boxes, bounds }) => {
    if (left > 0 && left + bounds.width > limit) [left, top] = [0, height + GAP]
    const moved = moveTo(left, top, boxes).boxes
    left += bounds.width + GAP
    width = Math.max(width, left - GAP)
    height = Math.max(height, top + bounds.height)
    return moved
  })
  // The view is usually a little wider than high.
  const space = Math.max(width / 1.25, height)
  return { boxes, bounds: boundsOf(width, height), space }
}

// The circle and the tile sit above their labels.
const CENTER = {
  account: -SIZE.account.height / 2 + RADIUS + 4,
  detail: -SIZE.detail.height / 2 + TILE / 2 + 3,
  title: 0
}

function createLook(mode: 'light' | 'dark') {
  const colors = LOOK[mode]
  const { theme } = createAtlasTheme(mode)

  const text = (
    context: CanvasRenderingContext2D,
    value: string,
    y: number,
    font: string,
    color: string,
    width: number
  ) => {
    context.font = `${font} ${FONT}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    const short = shorten(context, value, width - 8)
    // Keeps lines away from the letters.
    context.lineJoin = 'round'
    context.lineWidth = 5
    context.strokeStyle = colors.background
    context.strokeText(short, 0, y)
    context.fillStyle = color
    context.fillText(short, 0, y)
  }

  const visual: CanvasNodeVisual<Item> = {
    bounds: ({ data }) => boxOf([{ x: 0, y: 0, ...SIZE[data!.type] }]),
    // The origin is the center of the node.
    draw(context, { node, snapshot: { interaction } }) {
      const item = node.data!
      const { width, height } = SIZE[item.type]
      const marked =
        interaction.selectedNodeIds.includes(node.id) ||
        interaction.hoveredNodeId === node.id
      if (item.type === 'title') {
        const color = marked ? colors.path : colors.text
        return text(context, item.group.name, 0, '650 15px', color, width)
      }

      const alpha = context.globalAlpha
      const y = CENTER[item.type]
      const outline = item.type === 'detail' ? TILE / 2 : RADIUS
      context.beginPath()
      context.roundRect(
        -outline,
        y - outline,
        outline * 2,
        outline * 2,
        item.type === 'detail' ? 8 : outline
      )
      if (marked) {
        context.lineWidth = item.type === 'detail' ? 5 : 9
        context.strokeStyle = colors.path
        context.stroke()
      }
      // Covers the ends of the lines, also when the node is dimmed.
      context.globalAlpha = 1
      context.fillStyle = colors.background
      context.fill()
      context.globalAlpha = alpha
      context.fillStyle = colors.card
      context.fill()
      if (item.type === 'detail') {
        const { kind, label } = item.detail
        context.lineWidth = 1.25
        context.strokeStyle = marked ? colors.path : colors.border
        context.stroke()
        context.save()
        context.translate(-10, y - 10)
        context.scale(20 / 24, 20 / 24)
        context.lineWidth = 1.8
        context.lineCap = context.lineJoin = 'round'
        context.strokeStyle = colors.text
        context.stroke(new Path2D(ICONS[kind]))
        context.restore()
        text(context, label, height / 2 - 10, '13px', colors.muted, width)
        return
      }

      const { name, risk } = item.account
      const high = risk >= HIGH_RISK
      const color = high ? colors.high : colors.account
      const status = `${high ? 'High risk' : 'Risk'} ${risk}`
      context.fillStyle = color
      context.globalAlpha = alpha * 0.16
      context.fill()
      context.globalAlpha = alpha
      // The line around the account gets longer with the risk.
      context.lineWidth = 3.5
      context.strokeStyle = colors.track
      context.stroke()
      context.strokeStyle = color
      context.beginPath()
      context.arc(0, y, RADIUS, -Math.PI / 2, Math.PI * (risk / 50 - 0.5))
      context.stroke()
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.font = `650 14px ${FONT}`
      context.fillText(initials(name), 0, y + 0.5)
      text(context, name, height / 2 - 27, '650 14px', colors.text, width)
      const [font, ink] = high ? ['650 13px', color] : ['13px', colors.muted]
      text(context, status, height / 2 - 9, font!, ink!, width)
    },
    hitTest: () => true
  }

  return {
    theme: { ...theme, backgroundColor: 'transparent' },
    // The visual draws everything. The node itself only takes up the space.
    styleRules: {
      nodes: [
        {
          id: 'space',
          appearance: {
            node: {
              shape: 'rounded-rect' as const,
              fill: 'transparent',
              stroke: 'transparent',
              strokeWidth: 0
            },
            label: { visible: false }
          }
        }
      ],
      edges: [
        {
          id: 'line',
          appearance: { edge: { stroke: colors.line, strokeWidth: 1.5 } }
        }
      ]
    },
    interactionStyles: {
      focus: { node: { stroke: colors.path, strokeWidth: 2 } },
      highlight: { edge: { stroke: colors.path, strokeWidth: 2 } },
      dimmed: { node: { opacity: 0.25 }, edge: { opacity: 0.25 } }
    },
    visuals: { node: () => visual, edge: () => line }
  }
}

/** A line from circle to tile, in screen pixels. The nodes cover its ends. */
const ends = ({ edge, snapshot }: CanvasEdgeVisualContext<Item>) => {
  const { center, zoom, width, height } = snapshot.viewport
  const place = ({ x, y }: { x: number; y: number }, offset: number) => ({
    x: (x - center.x) * zoom + width / 2,
    y: (y + offset - center.y) * zoom + height / 2,
    width: 4,
    height: 4
  })
  return [
    place(edge.sourcePoint, CENTER.account),
    place(edge.targetPoint, CENTER.detail)
  ]
}
const line: CanvasEdgeVisual<Item> = {
  bounds: (visual) => boxOf(ends(visual)),
  draw(context, visual) {
    context.lineWidth = visual.edge.style.strokeWidth
    context.beginPath()
    for (const { x, y } of ends(visual)) context.lineTo(x, y)
    context.stroke()
  },
  // Lines only connect. They are not selected.
  hitTest: () => false
}

const phone = '(max-width: 640px)'
function useNarrow() {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(phone)
      media.addEventListener('change', changed)
      return () => media.removeEventListener('change', changed)
    },
    () => window.matchMedia(phone).matches,
    () => false
  )
}

const initials = (name: string) =>
  name
    .split(' ')
    .map((word) => word[0])
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .join('')

function shorten(context: CanvasRenderingContext2D, text: string, max: number) {
  if (context.measureText(text).width <= max) return text
  let end = text.length
  while (end > 0 && context.measureText(text.slice(0, end) + '…').width > max)
    end--
  return text.slice(0, end).trimEnd() + '…'
}
