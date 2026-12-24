import { reduceTransitiveEdges } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import type { Package } from './workspace.mts'

const BOX_HEIGHT = 30
const COLUMN_GAP = 48
const LETTER_WIDTH = 8.7 // one character of a 14px monospace font, rounded up
const FONT = '14px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace'
const THEMES = {
  light: { page: '#fff', box: '#eef4ff', line: '#57606a', text: '#1f2328' },
  dark: { page: '#0d1117', box: '#1c2b45', line: '#9198a1', text: '#f0f6fc' }
}

const withoutScope = (name: string) => name.replace(/^@[^/]+\//, '')
const round = (value: number) => Math.round(value * 10) / 10

function readGraph(packages: Package[]) {
  const names = packages.map((item) => item.name).sort()
  if (names.length === 0) throw new Error('No workspace packages found.')
  const links = packages.flatMap(({ name, dependencies, peerDependencies }) =>
    Object.keys({ ...dependencies, ...peerDependencies })
      .filter((target) => names.includes(target))
      .map((target) => ({ id: `${name} > ${target}`, source: name, target }))
  )
  links.sort((a, b) => (a.id < b.id ? -1 : 1))

  const graph = createGraphStore({
    nodes: names.map((id) => ({ id })),
    edges: links
  })
  const reduction = reduceTransitiveEdges(graph.snapshot())
  if (!reduction.complete) {
    const where = reduction.blockingEdgeIds.join(', ')
    throw new Error(`${reduction.explanation} ${where}`)
  }
  const kept = new Set(reduction.keptEdgeIds)
  return { names, links: links.filter((link) => kept.has(link.id)) }
}

export async function drawDiagram(packages: Package[]) {
  const { names, links } = readGraph(packages)
  // "@shop/ui" is labelled "ui", unless "@admin/ui" exists as well.
  const shortNames = names.map(withoutScope)
  const labelOf = (name: string) => {
    const label = withoutScope(name)
    return shortNames.filter((other) => other === label).length > 1
      ? name
      : label
  }

  // A package stands one column left of the furthest package it needs.
  const column = new Map(names.map((name) => [name, 0]))
  for (let pass = 0; pass < names.length; pass++) {
    for (const { source, target } of links) {
      const left = column.get(target)! + 1
      column.set(source, Math.max(column.get(source)!, left))
    }
  }
  const widths: number[] = []
  for (const [name, index] of column) {
    const width = labelOf(name).length * LETTER_WIDTH + 20
    widths[index] = Math.max(widths[index] ?? 0, width)
  }

  const nodes = names.map((id) => ({
    id,
    size: { width: widths[column.get(id)!], height: BOX_HEIGHT }
  }))
  // An invisible node behind the last column keeps all columns lined up.
  nodes.push({ id: 'anchor >', size: { width: 0, height: 0 } })
  const edges = names
    .filter((name) => column.get(name) === 0)
    .map((id) => ({ id: `${id} >`, source: id, target: 'anchor >' }))

  // A line that passes a column gets a thin slot there, so no box covers it.
  const routes = links.map(({ id, source, target }) => {
    const stops = [source]
    for (let at = column.get(source)! - 1; at > column.get(target)!; at--) {
      stops.push(`${id} ${at}`)
      nodes.push({ id: `${id} ${at}`, size: { width: widths[at], height: 6 } })
    }
    stops.push(target)
    stops.slice(1).forEach((next, index) => {
      edges.push({ id: `${id} ${next}`, source: stops[index], target: next })
    })
    return stops
  })

  const graph = createGraphStore({ nodes, edges }).snapshot()
  const layout = createHierarchicalLayout({
    direction: 'LR',
    rankSpacing: COLUMN_GAP,
    nodeSpacing: 12
  })
  const { positions, bounds } = layout.run(graph, {
    geometry: {
      units: 'world',
      provenance: {
        graphVersion: graph.version,
        styleRevision: 0,
        metricsRevision: 0
      },
      nodes: graph.nodes.map(({ id, key }, index) => ({
        id,
        key,
        size: nodes[index].size,
        padding: { top: 0, right: 0, bottom: 0, left: 0 }
      })),
      labels: []
    }
  })
  if (!bounds) throw new Error('The layout returned no positions.')

  const boxes = new Map(
    positions.map(({ id, position }, index) => {
      const { width } = nodes[index].size
      const left = round(position.x - width / 2 - bounds.minX + 12)
      const y = round(position.y - bounds.minY + 12)
      return [id, { left, right: round(left + width), y, width: round(width) }]
    })
  )
  const lines = routes.map((stops) => {
    const [start, ...rest] = stops.map((id) => boxes.get(id)!)
    let from = start
    const curves = rest.map((to) => {
      const middle = round((from.right + to.left) / 2)
      const curve = `H${from.right}C${middle} ${from.y} ${middle} ${to.y} ${to.left} ${to.y}`
      from = to
      return curve
    })
    return `<path d="M${start.right} ${start.y}${curves.join('')}"/>`
  })
  const labels = names.map((name) => {
    const { left, y, width } = boxes.get(name)!
    return `<rect x="${left}" y="${y - BOX_HEIGHT / 2}" width="${width}" height="${BOX_HEIGHT}" rx="6"/><text x="${round(left + width / 2)}" y="${y + 5}">${labelOf(name)}</text>`
  })
  const width = Math.ceil(bounds.maxX - bounds.minX + 24 - COLUMN_GAP)
  const height = Math.ceil(bounds.maxY - bounds.minY + 24)

  const render = (theme: keyof typeof THEMES) => {
    const { page, box, line, text } = THEMES[theme]
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<style>path{fill:none;stroke:${line};marker-end:url(#tip)}rect{fill:${box};stroke:${line}}text{fill:${text};font:${FONT};text-anchor:middle}</style>
<marker id="tip" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="8" markerHeight="8" orient="auto"><polygon points="0,0 8,4 0,8" fill="${line}"/></marker>
<rect width="${width}" height="${height}" style="fill:${page};stroke:none"/>
${[...lines, ...labels].join('\n')}
</svg>
`
  }
  return { width, light: render('light'), dark: render('dark') }
}
