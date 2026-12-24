import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { installGraphExtension } from '@graphspotlight/engine'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

/** The pages of an outdoor shop, by section. */
const sections: Record<string, [Tone, string]> = {
  Tents: [
    'blue',
    'Family tents, Trekking tents, Tarps, Pegs, Repair kits, Groundsheets, Awnings'
  ],
  Climbing: [
    'violet',
    'Ropes, Harnesses, Helmets, Carabiners, Chalk, Climbing shoes, Crash pads'
  ],
  Cooking: [
    'amber',
    'Stoves, Fuel, Pans, Cutlery, Cool boxes, Freeze-dried food, Water filters'
  ],
  Footwear: [
    'teal',
    'Hiking boots, Trail shoes, Sandals, Socks, Gaiters, Insoles, Laces'
  ],
  Sleeping: [
    'blue',
    'Sleeping bags, Mats, Pillows, Hammocks, Liners, Camp beds, Blankets'
  ],
  Backpacks: [
    'violet',
    'Day packs, Trekking packs, Kids packs, Rain covers, Dry bags, Hip bags, Straps'
  ],
  Navigation: [
    'amber',
    'Maps, Compasses, GPS devices, Watches, Head torches, Radios, Whistles'
  ],
  Advice: [
    'teal',
    'Packing lists, Tent finder, Boot care, Tour ideas, Weather, Knots, Rental'
  ]
}
const around = (index: number, count: number, radius: number, start = 0) => {
  const angle = start + (index / count) * 2 * Math.PI
  return { x: Math.cos(angle) * radius * 1.35, y: Math.sin(angle) * radius }
}
const groups = Object.entries(sections).map(
  ([name, [tone, pages]], index, all) => {
    const center = around(index, all.length, 520)
    return {
      nodes: [
        {
          id: name,
          label: name,
          position: center,
          attributes: { tone, size: 26 }
        },
        ...pages.split(', ').map((id, page, list) => {
          const { x, y } = around(page, list.length, 135, index)
          return {
            id,
            label: id,
            position: { x: center.x + x, y: center.y + y },
            attributes: { tone, size: 15 }
          }
        })
      ],
      edges: [
        {
          id: 'Home to ' + name,
          source: 'Home',
          target: name,
          directed: false
        },
        ...pages.split(', ').map((id) => ({
          id: name + ' to ' + id,
          source: name,
          target: id,
          directed: false
        }))
      ]
    }
  }
)
const graph = {
  nodes: [
    {
      id: 'Home',
      label: 'Home',
      position: { x: 0, y: 0 },
      attributes: { tone: 'gray', size: 34 }
    },
    ...groups.flatMap(({ nodes }) => nodes)
  ],
  edges: groups.flatMap(({ edges }) => edges)
}
/** Smaller zoom buttons, and the node count only for screen readers. */
const compactMinimap = `
  .with-minimap [role=group] button { min-width: 28px; min-height: 28px; padding: 0; margin-top: 6px }
  .with-minimap output { position: absolute; clip-path: inset(50%) }
`
type Page = { attributes: { tone?: unknown; size?: unknown } }

export function Minimap() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const renderer = useRef<CanvasGraphRenderer | null>(null)
  const rendererFactory = useCallback(
    () => (renderer.current = new CanvasGraphRenderer()),
    []
  )
  const styleRules = useMemo(
    () => ({
      nodes: Object.entries(look.tones).flatMap(([tone, colors]) =>
        [15, 26, 34].map((radius) => ({
          id: tone + radius,
          when: ({ attributes }: Page) =>
            attributes.tone === tone && attributes.size === radius,
          appearance: { node: { ...colors, radius } }
        }))
      )
    }),
    [look]
  )

  useEffect(() => {
    const engine = view?.getEngine()
    if (!engine || !renderer.current) return
    const dark = look.mode === 'dark'
    const minimap = createMinimapPlugin({
      renderer: renderer.current,
      label: 'Overview of all pages',
      width: innerWidth < 600 ? 150 : 250,
      height: innerWidth < 600 ? 110 : 170,
      margin: 12,
      appearance: {
        nodeMode: 'graph',
        minNodeSize: 5,
        nodeStyle: (node) => ({ fill: node.style.stroke }),
        palette: {
          panelBackground: dark ? '#131f33' : '#ffffff',
          panelText: dark ? '#eff5ff' : '#182741',
          panelBorder: look.tones.gray.stroke,
          buttonBackground: look.tones.gray.fill,
          buttonText: dark ? '#eff5ff' : '#182741',
          buttonBorder: look.tones.gray.stroke,
          background: dark ? '#101924' : '#f6f8fd',
          edgeStroke: look.tones.gray.stroke,
          viewportFill: look.tones.blue.stroke + '22',
          viewportStroke: look.tones.blue.stroke
        }
      }
    })
    const handle = installGraphExtension(engine, minimap)
    return () => handle.dispose()
  }, [view, look])

  return (
    <>
      <style>{compactMinimap}</style>
      <Graph
        className="surface with-minimap"
        ariaLabel="All pages of an outdoor shop"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        defaultViewport={{ center: { x: 480, y: 260 }, zoom: 0.95 }}
        onReady={setView}
      />
    </>
  )
}
