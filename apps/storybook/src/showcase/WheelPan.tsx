import { useEffect, useMemo, useRef, useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { panBy } from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

/** The stages of a bakery's night shift, from left to right. */
const stages: { tone: Tone; steps: string[] }[] = [
  { tone: 'gray', steps: ['Weigh flour', 'Feed starter'] },
  { tone: 'blue', steps: ['Mix dough'] },
  { tone: 'blue', steps: ['First rise', 'Chill butter'] },
  { tone: 'violet', steps: ['Shape loaves', 'Roll buns', 'Fold pastry'] },
  { tone: 'violet', steps: ['Second rise', 'Rest pastry'] },
  { tone: 'amber', steps: ['Bake bread', 'Bake croissants'] },
  { tone: 'amber', steps: ['Cool racks'] },
  { tone: 'teal', steps: ['Slice', 'Glaze', 'Pack'] },
  { tone: 'teal', steps: ['Load van'] },
  { tone: 'teal', steps: ['Open shop', 'Deliver to cafés'] }
]
const links =
  'Weigh flour>Mix dough, Feed starter>Mix dough, Mix dough>First rise, Mix dough>Chill butter, First rise>Shape loaves, First rise>Roll buns, Chill butter>Fold pastry, Shape loaves>Second rise, Roll buns>Second rise, Fold pastry>Rest pastry, Second rise>Bake bread, Rest pastry>Bake croissants, Bake bread>Cool racks, Bake croissants>Cool racks, Cool racks>Slice, Cool racks>Glaze, Cool racks>Pack, Slice>Load van, Glaze>Load van, Pack>Load van, Load van>Open shop, Load van>Deliver to cafés'
const graph = {
  nodes: stages.flatMap(({ tone, steps }, column) =>
    steps.map((id, row) => ({
      id,
      label: id,
      position: { x: column * 190, y: (row - (steps.length - 1) / 2) * 140 },
      attributes: { tone }
    }))
  ),
  edges: links.split(', ').map((id) => {
    const [source, target] = id.split('>')
    return { id, source, target }
  })
}

export function WheelPan() {
  const look = useLook()
  const frame = useRef<HTMLDivElement>(null)
  const view = useRef<GraphRef>(null)
  const [wheel, setWheel] = useState<'pan' | 'zoom'>('pan')
  const styleRules = useMemo(
    () => ({
      nodes: Object.entries(look.tones).map(([tone, node]) => ({
        id: tone,
        when: ({ attributes }: { attributes: { tone?: unknown } }) =>
          attributes.tone === tone,
        appearance: { node }
      }))
    }),
    [look]
  )

  useEffect(() => {
    if (wheel === 'zoom') return
    const element = frame.current!
    const pan = (event: WheelEvent) => {
      // A pinch on a trackpad arrives with ctrlKey. Leave zooming to the graph.
      if (event.ctrlKey || event.metaKey) return
      event.preventDefault()
      event.stopPropagation()
      const viewport = view.current?.getViewport()
      if (viewport)
        view.current!.setViewport(
          panBy(viewport, { x: -event.deltaX, y: -event.deltaY })
        )
    }
    const options = { capture: true, passive: false }
    element.addEventListener('wheel', pan, options)
    return () => element.removeEventListener('wheel', pan, options)
  }, [wheel])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Scrolling"
          options={[
            { value: 'pan', label: 'Moves the canvas' },
            { value: 'zoom', label: 'Zooms' }
          ]}
          value={wheel}
          onChange={setWheel}
        />
      </div>
      <div ref={frame}>
        <Graph
          ref={view}
          className="surface"
          ariaLabel="Steps of a bakery night shift"
          graph={graph}
          theme={look.theme}
          interactionStyles={look.interactionStyles}
          styleRules={styleRules}
          defaultViewport={{ center: { x: 410, y: 10 }, zoom: 1.15 }}
        />
      </div>
    </>
  )
}
