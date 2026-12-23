import { useCallback, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  createReactHtmlNodeLayer,
  Graph,
  type GraphRef
} from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

interface Task {
  title: string
  who: string
  when: string
  state: 'done' | 'ready' | 'waiting'
  toggle: () => void
}
// Title, person, date, place on the page and the tasks that come first.
const tasks: [string, string, string, number, number, string[]][] = [
  ['Find an apartment', 'Lena', '3 May', 0, 0, []],
  ['Sign the lease', 'Lena', '12 May', 270, -95, ['Find an apartment']],
  ['Book a van', 'Max', '20 May', 270, 95, ['Find an apartment']],
  ['Paint the walls', 'Max', '1 June', 540, -95, ['Sign the lease']],
  ['Pack the boxes', 'Lena', '8 June', 540, 95, ['Book a van']],
  ['Move in', 'Both', '10 June', 810, 0, ['Paint the walls', 'Pack the boxes']]
]
const colors = { Lena: '#7c4dd6', Max: '#0b7566', Both: '#b45f06' }
// A phone shows the plan from top to bottom.
const upright = window.innerWidth < 600

export function TaskCards() {
  const look = useLook()
  const [done, setDone] = useState(['Find an apartment', 'Book a van'])

  const graph = useMemo(
    () => ({
      nodes: tasks.map(([title, who, when, x, y, first]) => ({
        id: title,
        position: upright ? { x: y * 1.25, y: x * 0.62 } : { x, y },
        data: {
          title,
          who,
          when,
          state: done.includes(title)
            ? 'done'
            : first.every((task) => done.includes(task))
              ? 'ready'
              : 'waiting',
          toggle: () =>
            setDone((all) =>
              all.includes(title)
                ? all.filter((task) => task !== title)
                : [...all, title]
            )
        } satisfies Task
      })),
      edges: tasks.flatMap(([title, , , , , first]) =>
        first.map((task) => ({
          id: task + ' before ' + title,
          source: task,
          target: title
        }))
      )
    }),
    [done]
  )

  const renderer = useRef<CanvasGraphRenderer<Task>>()
  const rendererFactory = useCallback(
    () => (renderer.current = new CanvasGraphRenderer<Task>()),
    []
  )
  // One React component per node. The graph measures it and moves it along.
  const addCards = useCallback((view: GraphRef<Task>) => {
    renderer.current!.addLayer(
      createReactHtmlNodeLayer<Task>({
        measurements: view.getEngine()!,
        createRoot,
        renderCard: ({ node }) => <Card {...node.data!} />,
        estimatedSize: { width: 208, height: 116 },
        minZoom: 0.2
      })
    )
  }, [])

  const theme = useMemo(
    () => ({
      ...look.theme,
      node: { ...look.theme.node, fill: 'transparent', strokeWidth: 0 },
      edge: { ...look.theme.edge, strokeWidth: 2 }
    }),
    [look]
  )
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Plan for moving house"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={theme}
        rendererFactory={rendererFactory}
        onReady={addCards}
        fitToViewOnLayout={{
          padding: upright ? { top: 60, bottom: 60, left: 80, right: 80 } : 130
        }}
      />
      <p className="status" role="status">
        {done.length} of {tasks.length} tasks done
      </p>
    </>
  )
}

// Cards sit in a white box by default. Show only the card itself.
const showCardOnly = (card: HTMLElement | null) => {
  const box = card?.closest<HTMLElement>('[data-graphora-html-node]')
  if (box) box.style.background = 'transparent'
}

const badges = {
  done: { text: 'Done', color: undefined },
  ready: { text: 'Up next', color: 'var(--product-accent)' },
  waiting: { text: 'Waiting', color: 'var(--product-muted)' }
}

function Card({ title, who, when, state, toggle }: Task) {
  const { teal } = useLook().tones
  const { text, color = teal.stroke } = badges[state]
  return (
    <div
      ref={showCardOnly}
      style={{
        width: 208,
        boxSizing: 'border-box',
        padding: '12px 14px',
        borderRadius: 14,
        border: '1px solid var(--product-line)',
        borderTop: `4px solid ${color}`,
        background: 'var(--product-surface)',
        color: 'var(--product-text)',
        opacity: state === 'waiting' ? 0.72 : 1,
        font: '14px/1.4 Inter, system-ui, sans-serif'
      }}
    >
      <strong style={{ display: 'block', fontSize: 16 }}>{title}</strong>
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}
      >
        <span
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 24,
            height: 24,
            borderRadius: 12,
            background: colors[who as keyof typeof colors],
            color: '#fff',
            fontWeight: 700,
            fontSize: 12
          }}
        >
          {who[0]}
        </span>
        {who}
        <span style={{ marginLeft: 'auto', color: 'var(--product-muted)' }}>
          {when}
        </span>
      </div>
      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginTop: 10,
          color
        }}
      >
        <input
          type="checkbox"
          aria-label={title + ' is done'}
          checked={state === 'done'}
          disabled={state === 'waiting'}
          onChange={toggle}
        />
        {text}
      </label>
    </div>
  )
}
