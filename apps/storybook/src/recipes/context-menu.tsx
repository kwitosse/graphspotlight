import {
  Graph,
  GraphContextMenu,
  GraphControls,
  GraphPanel,
  type GraphContextMenuRef,
  type GraphId,
  type GraphMenuEntry,
  type GraphMenuTarget,
  type GraphStyleRules,
  type GraphSubmenu
} from '@graphspotlight/react'
import { useEffect, useMemo, useRef, useState } from 'react'

interface Task {
  state: State
  color?: string
  starred?: boolean
  who?: string
}
type State = 'Open' | 'Doing' | 'Done'

// An invented move to a new flat. Each line leads to what comes next.
const plan =
  'Sort things > Pack boxes, Buy boxes > Pack boxes, Pack boxes > Load van, Rent van > Load van, Load van > Drive over, Drive over > Unload, Unload > Return van, Unload > Party'
const steps = plan.split(', ').map((id) => id.split(' > ') as [string, string])
const start = [...new Set(steps.flat())].map((id) => ({
  id,
  label: id,
  data: { state: 'Open' } as Task
}))

const styleRules: GraphStyleRules<Task> = {
  nodes: [
    {
      id: 'color',
      when: ({ data }) => data?.color !== undefined,
      appearance: ({ data }) => ({ node: { fill: data!.color } })
    }
  ]
}
const colors = { Blue: '#2563eb', Green: '#15803d', Orange: '#c2410c' }
const states: State[] = ['Open', 'Doing', 'Done']

// Path data from an icon set such as @mdi/js.
const bin =
  'M19 4h-3.5l-1-1h-5l-1 1H5v2h14M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12z'
const person =
  'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8m0 10c4.4 0 8 1.8 8 4v2H4v-2c0-2.2 3.6-4 8-4z'

/** A component, for example of lucide-react. */
const Copy = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M9 9h11v11H9zM5 15H4V4h11v1" />
  </svg>
)

/** An app would ask its server. */
const loadPeople = async () => {
  await new Promise((resolve) => setTimeout(resolve, 600))
  return ['Ada', 'Ben', 'Chidi']
}

export function MoveChecklist() {
  const menu = useRef<GraphContextMenuRef>(null)
  const [tasks, setTasks] = useState(start)
  const [selected, setSelected] = useState<readonly GraphId[]>([])
  const [note, setNote] = useState('')

  const graph = useMemo(() => {
    const ids = new Set(tasks.map(({ id }) => id))
    return {
      nodes: tasks.map((task) => ({
        ...task,
        label: `${task.data.starred ? '★ ' : ''}${task.label}`
      })),
      edges: steps
        .filter(([from, to]) => ids.has(from) && ids.has(to))
        .map(([source, target]) => ({
          id: `${source} > ${target}`,
          source,
          target,
          directed: true
        }))
    }
  }, [tasks])
  // A menu that waits for a server does not stay open over another tab.
  useEffect(() => {
    const leave = () => menu.current?.close()
    document.addEventListener('visibilitychange', leave)
    return () => document.removeEventListener('visibilitychange', leave)
  }, [])

  const change = (id: GraphId, data: Partial<Task>) => {
    setTasks((all) =>
      all.map((task) =>
        task.id === id ? { ...task, data: { ...task.data, ...data } } : task
      )
    )
    setNote(`${id}: ${Object.values(data).join(', ')}`)
  }

  const entries = (target: GraphMenuTarget<Task>): GraphMenuEntry[] => {
    if (target.type === 'edge') return []
    if (target.type === 'canvas')
      return [
        {
          label: 'Start again',
          disabled: tasks === start,
          description: tasks === start ? 'Nothing has changed' : undefined,
          onSelect: () => setTasks(start)
        }
      ]
    const { id } = target.node
    const { state, starred, who } = tasks.find((task) => task.id === id)!.data
    const assign: GraphSubmenu = {
      label: 'Assign to',
      icon: person,
      items: async () =>
        (await loadPeople()).map((name) => ({
          label: name,
          checked: name === who,
          onSelect: () => change(id, { who: name })
        }))
    }
    return [
      {
        label: 'State',
        items: states.map((next) => ({
          label: next,
          checked: next === state,
          onSelect: () => change(id, { state: next })
        }))
      },
      assign,
      {
        label: 'Star',
        shortcut: 'S',
        checked: starred === true,
        onSelect: () => change(id, { starred: !starred })
      },
      {
        label: 'Copy name',
        icon: <Copy />,
        shortcut: 'Mod+C',
        onSelect: () => {
          void navigator.clipboard?.writeText(String(id))
          setNote(`Copied ${id}`)
        }
      },
      'separator',
      {
        label: 'Delete',
        icon: bin,
        shortcut: 'Delete',
        danger: true,
        onSelect: () => {
          setTasks((all) => all.filter((task) => task.id !== id))
          setNote(`Deleted ${id}`)
        }
      }
    ]
  }

  return (
    <>
      <Graph
        graph={graph}
        graphUpdatePolicy="preserve"
        styleRules={styleRules}
        onSelectionChange={({ selectedNodeIds }) =>
          setSelected([...selectedNodeIds])
        }
        ariaLabel="Tasks of a move"
        style={{ width: '100%', height: 520 }}
      >
        <GraphControls />
        <GraphPanel position="top-left">
          <button
            type="button"
            aria-haspopup="menu"
            disabled={selected.length !== 1}
            onClick={({ currentTarget }) =>
              menu.current?.open(
                { type: 'node', id: selected[0]! },
                currentTarget
              )
            }
          >
            Actions
          </button>
        </GraphPanel>
        <GraphContextMenu ref={menu} items={entries}>
          {(target, close) =>
            target.type === 'node' && (
              <div
                role="group"
                aria-label="Color"
                style={{ display: 'flex', gap: 8 }}
              >
                {Object.entries(colors).map(([name, color]) => (
                  <button
                    key={name}
                    type="button"
                    aria-label={name}
                    title={name}
                    style={{
                      width: 28,
                      height: 28,
                      minHeight: 0,
                      padding: 0,
                      border: 0,
                      borderRadius: '50%',
                      background: color
                    }}
                    onClick={() => {
                      change(target.node.id, { color })
                      close()
                    }}
                  />
                ))}
              </div>
            )
          }
        </GraphContextMenu>
      </Graph>
      <output aria-label="Last action">{note}</output>
    </>
  )
}
