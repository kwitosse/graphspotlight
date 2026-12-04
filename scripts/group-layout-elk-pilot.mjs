import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import process from 'node:process'
import { URL } from 'node:url'
import ELK from 'elkjs/lib/elk.bundled.js'

const require = createRequire(import.meta.url)
const version = require('elkjs/package.json').version
assert.equal(version, '0.12.1')
const fixture = JSON.parse(
  readFileSync(
    new URL(
      '../examples/vanilla/group-layout-regions/src/fixture.json',
      import.meta.url
    ),
    'utf8'
  )
)
const elk = new ELK()

function input(nested, rootRelative) {
  const groups = fixture.lanes.map(({ id, nodes }) => ({
    id,
    layoutOptions: { 'elk.padding': '[top=32,left=16,bottom=16,right=16]' },
    children: nodes.map((_, i) => ({ id: `${id}-${i + 1}`, ...fixture.card }))
  }))
  const members = groups.map((group) => group.children.map(({ id }) => id))
  const interleaved = members[0].flatMap((_, i) =>
    members.map((column) => column[i])
  )
  if (nested)
    groups[0].children.push({
      id: 'routing-relays',
      layoutOptions: { 'elk.padding': '[top=28,left=14,bottom=14,right=14]' },
      children: groups[0].children.splice(2)
    })
  return {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.direction': 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.json.shapeCoords': rootRelative ? 'ROOT' : 'PARENT',
      'elk.json.edgeCoords': rootRelative ? 'ROOT' : 'CONTAINER'
    },
    children: groups,
    edges: [
      ...members.flatMap((items) =>
        items
          .slice(1)
          .map((target, i) => ({ sources: [items[i]], targets: [target] }))
      ),
      ...interleaved
        .slice(1)
        .map((target, i) => ({ sources: [interleaved[i]], targets: [target] }))
    ].map((edge, i) => ({ ...edge, id: `link-${i + 1}` }))
  }
}

function flatten(root, rootRelative) {
  const shapes = new Map()
  const edges = []
  function visit(node, parent) {
    const x = (node.x ?? 0) + (rootRelative ? 0 : (parent?.x ?? 0))
    const y = (node.y ?? 0) + (rootRelative ? 0 : (parent?.y ?? 0))
    const shape = {
      id: node.id,
      parentId: parent?.id,
      group: Boolean(node.children),
      x,
      y,
      width: node.width,
      height: node.height
    }
    assert.ok([x, y, shape.width, shape.height].every(Number.isFinite))
    shapes.set(node.id, shape)
    edges.push(...(node.edges ?? []))
    for (const child of node.children ?? []) visit(child, shape)
  }
  visit(root)
  const routes = new Map(
    edges.map((edge) => {
      const offset = rootRelative ? { x: 0, y: 0 } : shapes.get(edge.container)
      assert.ok(offset, `Unresolved container for ${edge.id}`)
      assert.ok(edge.sections?.length, `Missing sections for ${edge.id}`)
      return [
        edge.id,
        edge.sections.map((section) =>
          [
            section.startPoint,
            ...(section.bendPoints ?? []),
            section.endPoint
          ].map(({ x, y }) => {
            assert.ok(Number.isFinite(x) && Number.isFinite(y))
            return [x + offset.x, y + offset.y]
          })
        )
      ]
    })
  )
  return { shapes, routes }
}

const close = (a, b) => Math.abs(a - b) < 1e-6
function matchingCoordinates(root, relative) {
  for (const [id, shape] of root.shapes) {
    const expected = relative.shapes.get(id)
    for (const field of ['x', 'y', 'width', 'height'])
      assert.ok(close(shape[field], expected[field]))
  }
  for (const [id, sections] of root.routes) {
    const expected = relative.routes.get(id)
    assert.equal(sections.length, expected.length)
    for (const [i, points] of sections.entries()) {
      assert.equal(points.length, expected[i].length)
      for (const [j, point] of points.entries())
        assert.ok(
          point.every((coordinate, k) => close(coordinate, expected[i][j][k]))
        )
    }
  }
}

const report = []
for (const nested of [false, true]) {
  const rawRoot = await elk.layout(input(nested, true))
  const rawRelative = await elk.layout(input(nested, false))
  const root = flatten(rawRoot, true)
  const relative = flatten(rawRelative, false)
  matchingCoordinates(root, relative)

  const shapes = [...root.shapes.values()].filter(({ parentId }) => parentId)
  const groups = shapes.filter(({ group }) => group)
  assert.equal(shapes.length - groups.length, 12)
  for (const shape of shapes.filter(({ parentId }) => parentId !== 'root')) {
    const parent = root.shapes.get(shape.parentId)
    const header = parent.id === 'routing-relays' ? 28 : 32
    assert.ok(shape.x >= parent.x && shape.y >= parent.y + header - 1e-6)
    assert.ok(shape.x + shape.width <= parent.x + parent.width + 1e-6)
    assert.ok(shape.y + shape.height <= parent.y + parent.height + 1e-6)
  }
  for (const [i, a] of groups.entries())
    for (const b of groups
      .slice(i + 1)
      .filter((b) => b.parentId === a.parentId))
      assert.ok(
        a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y
      )

  const relativeInternal = rawRelative.edges.find(
    ({ container }) => container === 'routing'
  )
  const rootInternal = rawRoot.edges.find(
    ({ id }) => id === relativeInternal?.id
  )
  assert.ok(relativeInternal && rootInternal)
  assert.notDeepEqual(
    relativeInternal.sections[0].startPoint,
    rootInternal.sections[0].startPoint
  )
  report.push({
    nested,
    groupCount: groups.length,
    nodeCount: shapes.length - groups.length,
    edgeCount: root.routes.size,
    sectionCount: [...root.routes.values()].reduce(
      (sum, sections) => sum + sections.length,
      0
    ),
    groups,
    witness: {
      edge: rootInternal.id,
      relative: relativeInternal.sections[0].startPoint,
      root: rootInternal.sections[0].startPoint
    }
  })
}
process.stdout.write(
  JSON.stringify(
    {
      elkjs: version,
      rootCoordinates: 'verified against parent and edge container offsets',
      runs: report
    },
    null,
    2
  ) + '\n'
)
