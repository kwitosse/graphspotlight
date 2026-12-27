import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

/**
 * An option of `Graph` that exists in one framework only is easy to miss. A new
 * one has to reach all four, or stand here with the reason.
 */
const REACT_ONLY: Readonly<Record<string, string>> = {
  renderNode: 'React elements as nodes',
  selectedRow: 'rows of renderNode',
  onSelectedRowChange: 'rows of renderNode',
  className: 'a class on the element does it',
  style: 'a style on the element does it',
  role: 'an attribute on the element does it',
  tabIndex: 'an attribute on the element does it',
  focusOnPointerDown: 'open',
  collapseOnClick: 'open',
  rearrangeOnCollapse: 'open',
  onPanCancel: 'open',
  onDoubleClickZoomLifecycle: 'open',
  onNodeDragLifecycle: 'open'
}

/** Two-way bindings are named after the value in Vue and Angular. */
const TWO_WAY: Readonly<Record<string, string>> = {
  onPinnedNodesChange: 'pinnedNodeIds',
  onCollapsedGroupsChange: 'collapsedGroupIds',
  onCollapsedNodesChange: 'collapsedNodeIds'
}

const report = (name: string) =>
  readFile(new URL(`../api/${name}.api.md`, import.meta.url), 'utf8')

/** The lines of a declaration up to the comment that names the next one. */
function declaration(text: string, start: RegExp): string {
  const found = text.slice(text.search(start))
  return found.slice(0, found.search(/^\/\/ /m))
}

const react = await report('react')
const names = ['GraphProps', 'GraphStructureProps'].flatMap((type) =>
  [
    ...declaration(react, new RegExp(`^interface ${type}\\b`, 'm')).matchAll(
      /^ {4}readonly (\w+)/gm
    )
  ].map((match) => match[1]!)
)
const eventOf = (name: string) =>
  /^on[A-Z]/.test(name) ? name[2]!.toLowerCase() + name.slice(3) : undefined

describe.each<
  [string, RegExp, (name: string, event: string | undefined) => string]
>([
  [
    'vue',
    /^const Graph:/m,
    (name, event) =>
      TWO_WAY[name] ? `'update:${TWO_WAY[name]}'` : `${event ?? name}: `
  ],
  [
    'svelte',
    /^interface GraphProps\b/m,
    (name, event) => `readonly ${event ? `on${event}` : name}?: `
  ],
  [
    'angular',
    /^class GraphComponent\b/m,
    (name, event) =>
      `readonly ${TWO_WAY[name] ? `${TWO_WAY[name]}Change` : (event ?? name)}: `
  ]
])('Graph in %s', (framework, start, spell) => {
  it('has every option and event of React', async () => {
    const own = declaration(await report(framework), start)
    expect(names.length).toBeGreaterThan(50)
    expect(
      names.filter(
        (name) =>
          !(name in REACT_ONLY) &&
          // A slot in Vue and content in Angular.
          name !== 'children' &&
          !own.includes(spell(name, eventOf(name))) &&
          !own.includes(`readonly ${name}: `)
      )
    ).toEqual([])
  })
})

it('lists no option that React no longer has', () => {
  expect(
    Object.keys(REACT_ONLY).filter((name) => !names.includes(name))
  ).toEqual([])
})
