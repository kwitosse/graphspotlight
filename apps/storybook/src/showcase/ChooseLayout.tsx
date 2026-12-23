import { useMemo, useRef, useState } from 'react'
import {
  createCircularLayout,
  createForceLayout,
  createRadialLayout,
  createTreeLayout
} from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

const origin = 'Indo-European'
const families: { name: string; tone: Tone; languages: string[] }[] = [
  { name: 'Celtic', tone: 'teal', languages: ['Breton', 'Irish', 'Welsh'] },
  { name: 'Germanic', tone: 'blue', languages: ['Dutch', 'English', 'German'] },
  {
    name: 'Romance',
    tone: 'amber',
    languages: ['French', 'Italian', 'Spanish']
  },
  { name: 'Slavic', tone: 'violet', languages: ['Czech', 'Polish', 'Russian'] }
]
const links = families.flatMap(({ name, languages }) => [
  { id: name, source: origin, target: name },
  ...languages.map((language) => ({
    id: name + ' ' + language,
    source: name,
    // Rings follow the ID order, so the family name keeps relatives together.
    target: name + ' ' + language
  }))
])
const graph = {
  nodes: [origin, ...links.map(({ target }) => target)].map((id) => ({
    id,
    label: id.split(' ').at(-1)
  })),
  edges: links
}

const narrow = window.matchMedia('(max-width: 40rem)').matches
// Keep the names visible when the whole graph is zoomed out.
const rendererFactory = () =>
  new CanvasGraphRenderer({ labels: { minZoom: 0 } })
const layouts = {
  tree: {
    label: 'Tree',
    use: 'A tree shows which language belongs to which family, level by level.',
    layout: createTreeLayout({
      rootIds: [origin],
      direction: narrow ? 'LR' : 'TB',
      nodeGap: narrow ? 50 : 92,
      levelGap: narrow ? 130 : 170
    })
  },
  rings: {
    label: 'Rings',
    use: 'Rings show how many steps each language is away from the common origin.',
    layout: createRadialLayout({ rootId: origin, ringGap: 130 })
  },
  circle: {
    label: 'Circle',
    use: 'A circle gives every language the same weight.',
    layout: createCircularLayout({ radius: 260 })
  },
  force: {
    label: 'Force',
    use: 'A force layout pulls related languages together, even when there is no clear order.',
    layout: createForceLayout({ spacing: 'labels', iterations: 400, seed: 3 })
  }
}
type Item = { id: string | number }
type LayoutName = keyof typeof layouts
const options = Object.entries(layouts).map(([value, { label }]) => ({
  value: value as LayoutName,
  label
}))
const fitToView = { padding: 32, extent: 'rendered' } as const

export function ChooseLayout() {
  const look = useLook()
  const [name, setName] = useState<LayoutName>('tree')
  const graphRef = useRef<GraphRef>(null)
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'origin',
          when: ({ id }: Item) => id === origin,
          appearance: { node: { ...look.tones.gray, radius: 28 } }
        },
        ...families.map(({ name, tone }) => ({
          id: name,
          when: ({ id }: Item) => String(id).startsWith(name),
          appearance: {
            node: { ...look.tones[tone], radius: narrow ? 11 : 22 },
            label: { fontSize: narrow ? 11 : 14 }
          }
        }))
      ]
    }),
    [look]
  )

  async function arrange(next: LayoutName) {
    setName(next)
    const engine = graphRef.current?.getEngine()
    if (!engine) return
    // Calculate the new positions, then move every node there.
    const result = await layouts[next].layout.run(engine.viewSnapshot())
    engine.animateLayoutResult(result, { durationMs: 700, fitToView })
  }

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Layout"
          options={options}
          value={name}
          onChange={arrange}
        />
        <ul className="legend end">
          {families.map(({ name, tone }) => (
            <li key={name}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {name}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        ref={graphRef}
        className="surface"
        style={narrow ? { height: 560 } : undefined}
        rendererFactory={rendererFactory}
        ariaLabel="European languages and their families"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={layouts.tree.layout}
        fitToViewOnLayout={fitToView}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {layouts[name].use}
      </p>
    </>
  )
}
