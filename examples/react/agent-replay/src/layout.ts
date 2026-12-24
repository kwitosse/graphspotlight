import type { Run, Step } from './run'

interface Point {
  x: number
  y: number
}
export interface FileSpot extends Point {
  id: string
  path: string
  /** Indexes in `run.steps`, in order. */
  steps: number[]
}
export interface Link {
  id: string
  source: string
  target: string
  /** `next` leads to the next step, `turn` to the next line. */
  type: 'next' | 'turn' | 'file'
  /** The step that makes this link appear. */
  step: number
  waypoints?: Point[]
}
export interface Plan {
  /** A position for each step, in the order of `run.steps`. */
  steps: Point[]
  files: FileSpot[]
  links: Link[]
}

const COLUMN = 104
const ROW = 88
const FILE_ROW = 66
const FILE_GAP = 104
const LINE_LENGTH = 22

interface Batch {
  steps: number[]
  column: number
  start: number
}
interface Section {
  batches: { batch: Batch; agent: number }[]
  /** Rows taken in each column, as pairs of first and last. */
  taken: Map<number, [number, number][]>
  files: Map<string, number[]>
  width: number
}

/**
 * Places the whole run before it plays, so that nothing moves while the graph
 * grows. Time runs from left to right. Each prompt starts a new section,
 * subagents get rows of their own above and below the main agent, and files
 * lie next to the steps that touched them.
 */
export function planRun(run: Run): Plan {
  const { steps } = run
  const index = new Map(steps.map(({ id }, at) => [id, at]))
  const batches = run.agents.map(() => [] as Batch[])
  const byBatch = new Map<string, Batch>()
  steps.forEach((step, at) => {
    const known = byBatch.get(step.batch)
    if (known) return void known.steps.push(at)
    const batch = { steps: [at], column: 0, start: step.start }
    byBatch.set(step.batch, batch)
    batches[step.agent]!.push(batch)
  })
  const children = new Map<number, number[]>()
  const endOf = run.agents.map(() => 0)
  for (const step of steps)
    endOf[step.agent] = Math.max(endOf[step.agent]!, step.end)
  run.agents.forEach(({ startedBy }, agent) => {
    const by = index.get(startedBy ?? '')
    if (agent > 0 && by !== undefined && batches[agent]!.length > 0)
      children.set(by, [...(children.get(by) ?? []), agent])
  })
  const childrenOf = (batch: Batch) =>
    batch.steps.flatMap((at) => children.get(at) ?? [])

  const links: Link[] = []
  const link = (source: number, target: number, type: Link['type'] = 'next') =>
    links.push({
      id: `${steps[source]!.id}>${steps[target]!.id}`,
      source: steps[source]!.id,
      target: steps[target]!.id,
      type,
      step: target
    })
  const y = steps.map(() => 0)
  const sections: Section[] = []
  const sectionOf = steps.map(() => 0)
  const spineEnds: { from: number; to: number }[] = []
  // A broken file could name an agent as its own parent.
  const visited = new Set<number>([0])

  /** Sets the columns of an agent and returns the next free one. */
  function setColumns(agent: number, first: number, section: Section): number {
    let column = first
    let widest = first
    batches[agent]!.forEach((batch, position) => {
      batch.column = column
      section.batches.push({ batch, agent })
      const next = batches[agent]![position + 1]
      const { after, waited } = startChildren(batch, column, section, next)
      column = Math.max(column + 1, waited)
      widest = Math.max(widest, column, after)
    })
    return widest
  }
  function startChildren(
    batch: Batch,
    column: number,
    section: Section,
    next: Batch | undefined
  ) {
    let after = column + 1
    let waited = column + 1
    for (const child of childrenOf(batch)) {
      if (visited.has(child)) continue
      visited.add(child)
      const free = setColumns(child, column + 1, section)
      after = Math.max(after, free)
      if (next && endOf[child]! <= next.start) waited = Math.max(waited, free)
    }
    return { after, waited }
  }

  let section: Section | null = null
  let column = 0
  let previous: Batch | null = null
  for (const [position, batch] of batches[0]!.entries()) {
    const isPrompt = steps[batch.steps[0]!]!.kind === 'prompt'
    // Agents report back to the next step, so it stays in the same section.
    const isFull =
      column >= LINE_LENGTH && previous && childrenOf(previous).length === 0
    if (!section || isPrompt || isFull) {
      section = { batches: [], taken: new Map(), files: new Map(), width: 0 }
      sections.push(section)
      if (previous)
        spineEnds.push({ from: middle(previous), to: middle(batch) })
      column = 0
      previous = null
    }
    batch.column = column
    section.batches.push({ batch, agent: 0 })
    const { after, waited } = startChildren(
      batch,
      column,
      section,
      batches[0]![position + 1]
    )
    column = Math.max(column + 1, waited)
    section.width = Math.max(section.width, column, after)
    previous = batch
  }

  sections.forEach((current, at) => {
    for (const { batch } of current.batches)
      for (const step of batch.steps) sectionOf[step] = at
    placeRows(current)
  })
  connect()

  function placeRows(current: Section) {
    const placed = new Set<number>()
    place(
      0,
      0,
      current.batches.filter(({ agent }) => agent === 0)
    )

    function place(
      agent: number,
      row: number,
      own: { batch: Batch; agent: number }[]
    ) {
      placed.add(agent)
      const last = own.at(-1)?.batch.column ?? 0
      for (let at = own[0]?.batch.column ?? 0; at <= last; at++)
        take(current, at, row, row)
      for (const { batch } of own) {
        // Steps that started an agent stand in that agent's row.
        const others = batch.steps.filter((step) => !children.has(step))
        others.forEach((step, position) => {
          y[step] = row + position - (others.length - 1) / 2
        })
        if (others.length > 0)
          take(
            current,
            batch.column,
            row - (others.length - 1) / 2,
            row + (others.length - 1) / 2
          )
      }
      let side = -1
      for (const { batch } of own)
        for (const step of batch.steps)
          for (const [nth, child] of (children.get(step) ?? []).entries()) {
            if (placed.has(child)) continue
            const childBatches = current.batches.filter(
              (item) => item.agent === child
            )
            const free = findRow(current, batch.column, childBatches, row, side)
            side = -side
            if (nth === 0) y[step] = free
            take(current, batch.column, free, free)
            place(child, free, childBatches)
          }
    }
  }

  function findRow(
    current: Section,
    from: number,
    own: { batch: Batch }[],
    row: number,
    side: number
  ): number {
    const needs = new Map<number, number>([[from, 0]])
    const last = own.at(-1)?.batch.column ?? from
    for (let at = from; at <= last; at++) needs.set(at, 0)
    for (const { batch } of own) {
      const count = batch.steps.filter((step) => !children.has(step)).length
      needs.set(batch.column, Math.max(0, (count - 1) / 2))
    }
    const fits = (candidate: number) =>
      [...needs].every(([at, half]) =>
        (current.taken.get(at) ?? []).every(
          ([low, high]) =>
            candidate + half <= low - 1 || candidate - half >= high + 1
        )
      )
    for (let distance = 1.5; ; distance += 0.5)
      for (const direction of [side, -side])
        if (fits(row + direction * distance)) return row + direction * distance
  }

  function connect() {
    batches.forEach((own, agent) => {
      own.forEach((batch, position) => {
        const before = own[position - 1]
        const isSplit =
          before && sectionOf[before.steps[0]!] !== sectionOf[batch.steps[0]!]
        if (before && !isSplit) {
          const [main, ...others] = exitsOf(before, batch.start)
          for (const step of batch.steps) link(main!, step)
          // Every parallel step and agent leads on to the next one.
          for (const step of others) link(step, middle(batch))
        }
        if (agent > 0 && position === 0) {
          const by = index.get(run.agents[agent]!.startedBy ?? '')
          if (by !== undefined) for (const step of batch.steps) link(by, step)
        }
      })
    })
  }

  // Sections fill lines like words on a page, so long sessions stay compact.
  const total = sections.reduce((sum, { width }) => sum + width + 1, 0)
  const lineWidth = Math.max(LINE_LENGTH + 4, Math.sqrt(total * 14))
  const files: FileSpot[] = []
  const positions: Point[] = steps.map(() => ({ x: 0, y: 0 }))
  steps.forEach((step, at) => {
    const own = sections[sectionOf[at]!]!.files
    for (const path of step.files) own.set(path, [...(own.get(path) ?? []), at])
  })
  const measured = sections.map((current, at) => {
    const rows = [...current.taken.values()].flat(2)
    const top = Math.min(0, ...rows) * ROW
    const bottom = Math.max(0, ...rows) * ROW
    const spots = placeFiles(current, top, bottom)
    files.push(
      ...spots.map(({ path, x, y, steps }) => ({
        id: `f${at}:${path}`,
        path,
        x,
        y,
        steps
      }))
    )
    return {
      spots: files.slice(files.length - spots.length),
      top: Math.min(top, ...spots.map(({ y }) => y)),
      bottom: Math.max(bottom, ...spots.map(({ y }) => y)),
      width: Math.max(
        current.width,
        ...spots.map(({ x }) => Math.ceil(x / COLUMN) + 1)
      )
    }
  })
  let lineTop = 0
  let from = 0
  const lineOf = sections.map(() => 0)
  const lineStart: number[] = []
  while (from < sections.length) {
    let until = from
    let used = 0
    while (
      until < sections.length &&
      (until === from || used + measured[until]!.width <= lineWidth)
    )
      used += measured[until++]!.width + 1
    const line = measured.slice(from, until)
    const spine = lineTop - Math.min(...line.map(({ top }) => top))
    lineStart.push(lineTop)
    let left = 0
    for (let at = from; at < until; at++) {
      lineOf[at] = lineStart.length - 1
      const { spots, width } = measured[at]!
      for (const spot of spots) {
        spot.x += left
        spot.y += spine
      }
      for (const { batch } of sections[at]!.batches)
        for (const step of batch.steps)
          positions[step] = {
            x: left + batch.column * COLUMN,
            y: spine + y[step]! * ROW
          }
      left += (width + 1) * COLUMN
    }
    lineTop = spine + Math.max(...line.map(({ bottom }) => bottom)) + ROW * 2.4
    from = until
  }
  for (const { from, to } of spineEnds) {
    const line = lineOf[sectionOf[to]!]!
    link(from, to, 'turn')
    if (line === lineOf[sectionOf[from]!]) continue
    // Run back to the left between the two lines.
    const gap = lineStart[line]! - ROW * 1.05
    links.at(-1)!.waypoints = [
      { x: positions[from]!.x + COLUMN / 2, y: positions[from]!.y },
      { x: positions[from]!.x + COLUMN / 2, y: gap },
      { x: positions[to]!.x - COLUMN / 2, y: gap },
      { x: positions[to]!.x - COLUMN / 2, y: positions[to]!.y }
    ]
  }
  for (const file of files)
    for (const at of new Set(file.steps))
      links.push({
        id: `${file.id}>${steps[at]!.id}`,
        source: steps[at]!.id,
        target: file.id,
        type: 'file',
        step: at
      })
  return { steps: positions, files, links }

  function middle(batch: Batch): number {
    const own = batch.steps.filter((step) => !children.has(step))
    const list = own.length > 0 ? own : batch.steps
    return list[(list.length - 1) >> 1]!
  }

  /** The steps that lead on after a batch. An agent reports back when done. */
  function exitsOf(batch: Batch, next: number): number[] {
    const first = middle(batch)
    const exits = [first, ...batch.steps.filter((step) => step !== first)]
    return [
      ...new Set(
        exits.flatMap((step) => {
          const done = (children.get(step) ?? []).filter(
            (child) => endOf[child]! <= next && batches[child]!.length > 0
          )
          return done.length === 0
            ? [step]
            : done.map((child) => middle(batches[child]!.at(-1)!))
        })
      )
    ]
  }

  function placeFiles(current: Section, top: number, bottom: number) {
    const spots = [...current.files].map(([path, touched]) => ({
      path,
      steps: touched,
      // Between all its steps, but not far from the first one.
      x:
        COLUMN *
        Math.min(
          columnOf(touched[0]!) + 6,
          average(touched.map((at) => columnOf(at)))
        ),
      above: average(touched.map((at) => y[at]!)) < -0.5,
      y: 0
    }))
    spots.sort((a, b) => a.x - b.x)
    for (const above of [true, false]) {
      const rowEnds: number[] = []
      for (const spot of spots) {
        if (spot.above !== above) continue
        // Every other row is shifted, so that lines to it find a gap.
        const fitX = (row: number) =>
          Math.max(
            spot.x + ((row % 2) * FILE_GAP) / 2,
            (rowEnds[row] ?? -Infinity) + FILE_GAP
          )
        let best = 0
        let cost = Infinity
        for (let row = 0; row <= rowEnds.length; row++) {
          const x = fitX(row)
          const next = x - spot.x + row * 110
          if (next < cost) [best, cost] = [row, next]
        }
        spot.x = fitX(best)
        rowEnds[best] = spot.x
        const distance = ROW * 1.35 + best * FILE_ROW
        spot.y = above ? top - distance : bottom + distance
      }
    }
    return spots
  }
  function columnOf(at: number) {
    return byBatch.get(steps[at]!.batch)!.column
  }
}

function take(section: Section, column: number, low: number, high: number) {
  const rows = section.taken.get(column) ?? []
  section.taken.set(column, rows)
  rows.push([low, high])
}
const average = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

/** The steps that touched a file or lie next to a step, for highlighting. */
export function neighborsOf(plan: Plan, id: string) {
  const links = plan.links.filter(
    ({ source, target }) => source === id || target === id
  )
  return {
    nodes: [
      ...new Set([
        id,
        ...links.flatMap(({ source, target }) => [source, target])
      ])
    ],
    edges: links.map((item) => item.id)
  }
}
export type { Step }
