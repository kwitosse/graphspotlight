import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ContextMenu, type MenuItem, type MenuState } from './ContextMenu'
import {
  GraphView,
  type Arrangement,
  type GraphViewHandle,
  type MenuRequest,
  type Selection
} from './GraphView'
import { Icon, Logo } from './Icon'
import { Inspector } from './Inspector'
import { KindIcon } from './KindIcon'
import { loadLabel } from './labels'
import { Search } from './Search'
import type { KnowledgeRow, KnowledgeSource } from './neo4j/source'
import { toWords, type KnowledgeGraph } from './neo4j/toGraph'
import { useKnowledgeGraph } from './useKnowledgeGraph'
import {
  findPath,
  toVisibleGraph,
  withUtilization,
  type Filters
} from './visibleGraph'

const NOTHING_HIDDEN: Filters = {
  kinds: new Set(),
  types: new Set(),
  nodes: new Set(),
  focus: null
}
const FREE: Arrangement = { type: 'free' }
const LAYOUTS = [
  { type: 'free', label: 'Free' },
  { type: 'rings', label: 'Rings' },
  { type: 'levels', label: 'Levels' }
] as const

export function App({ source }: { source: KnowledgeSource }) {
  const {
    graph: loadedGraph,
    loads,
    startError,
    startNode,
    add,
    expand,
    restart
  } = useKnowledgeGraph(source)
  const view = useRef<GraphViewHandle | null>(null)
  const [selection, setSelection] = useState<Selection>(null)
  const [hidden, setHidden] = useState(NOTHING_HIDDEN)
  const [arrangement, setArrangement] = useState(FREE)
  const [showUtilization, setShowUtilization] = useState(true)
  const [sizeByImportance, setSizeByImportance] = useState(false)
  // A path search waits for its second node while `to` is missing.
  const [route, setRoute] = useState<{ from: string; to?: string } | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)

  // Slider values stay in the app. They are never written to the database.
  const [utilization, setUtilization] = useState<ReadonlyMap<string, number>>(
    new Map()
  )
  const graph = useMemo(
    () => withUtilization(loadedGraph, utilization),
    [loadedGraph, utilization]
  )
  const visible = useMemo(() => toVisibleGraph(graph, hidden), [graph, hidden])
  const path = useMemo(
    () => (route?.to ? findPath(visible, route.from, route.to) : null),
    [visible, route]
  )
  const kinds = useMemo(
    () => countBy(graph.nodes, (node) => node.data!.kind),
    [graph]
  )
  const types = useMemo(
    () => countBy(graph.edges ?? [], (edge) => edge.data!.type),
    [graph]
  )
  const pipeTypes = useMemo(
    () =>
      new Set(
        (graph.edges ?? [])
          .filter((edge) => edge.data!.utilization !== undefined)
          .map((edge) => edge.data!.type)
      ),
    [graph]
  )
  const nameOf = (id: string) =>
    graph.nodes.find((node) => node.id === id)?.label ?? id

  useEffect(() => {
    if (startNode) setSelection({ type: 'node', id: startNode })
  }, [startNode])

  const select = (next: Selection) => {
    if (route && !route.to && next?.type === 'node' && next.id !== route.from)
      setRoute({ from: route.from, to: next.id })
    setSelection(next)
  }
  const reveal = (id: string, kind: string) =>
    setHidden((current) => ({
      ...current,
      kinds: without(current.kinds, kind),
      nodes: without(current.nodes, id),
      focus: null
    }))
  const show = (id: string) => {
    if (!visible.nodes.some((node) => node.id === id))
      reveal(id, graph.nodes.find((node) => node.id === id)?.data?.kind ?? '')
    select({ type: 'node', id })
  }
  const openResult = (row: KnowledgeRow) => {
    const id = row.node.elementId
    if (!graph.nodes.some((node) => node.id === id)) {
      add(row)
      reveal(id, row.node.labels[0] ?? 'Node')
      select({ type: 'node', id })
    } else show(id)
  }
  const load = (id: string) => {
    setHidden((current) =>
      current.focus ? { ...current, focus: id } : current
    )
    void expand(id)
  }
  const startOver = () => {
    setSelection(null)
    setHidden(NOTHING_HIDDEN)
    setArrangement(FREE)
    setRoute(null)
    setUtilization(new Map())
    restart()
  }
  const arrange = (type: Arrangement['type']) => {
    const center = selection?.type === 'node' ? selection.id : startNode
    if (type === 'rings' && center) setArrangement({ type, center })
    else setArrangement(type === 'levels' ? { type } : FREE)
  }
  const saveImage = () => {
    const url = view.current?.toImage()
    if (!url) return
    const link = document.createElement('a')
    link.href = url
    link.download = 'knowledge-graph.png'
    link.click()
  }

  const nodeItems = (id: string): MenuItem[] => {
    const node = visible.nodes.find((item) => item.id === id)
    if (!node) return []
    return [
      ...(node.data.missing > 0
        ? [
            {
              icon: 'expand' as const,
              label: loadLabel(node.data.missing),
              run: () => load(id)
            }
          ]
        : []),
      {
        icon: 'path',
        label: 'Find a path from here',
        run: () => setRoute({ from: id })
      },
      {
        icon: 'focus',
        label: 'Show only its neighbors',
        run: () => setHidden((current) => ({ ...current, focus: id }))
      },
      {
        icon: 'rings',
        label: 'Arrange in rings around it',
        run: () => setArrangement({ type: 'rings', center: id })
      },
      {
        icon: 'hidden',
        label: 'Hide this node',
        run: () => {
          setHidden((current) => ({
            ...current,
            nodes: new Set([...current.nodes, id]),
            focus: current.focus === id ? null : current.focus
          }))
          setSelection(null)
        }
      }
    ]
  }
  const edgeItems = (id: string): MenuItem[] => {
    const edge = visible.edges.find((item) => item.id === id)
    if (!edge) return []
    const { type } = edge.data
    return [
      {
        icon: 'in',
        label: `Go to “${nameOf(String(edge.source))}”`,
        run: () => show(String(edge.source))
      },
      {
        icon: 'out',
        label: `Go to “${nameOf(String(edge.target))}”`,
        run: () => show(String(edge.target))
      },
      {
        icon: 'hidden',
        label: `Hide all “${toWords(type)}”`,
        run: () => {
          setHidden((current) => ({
            ...current,
            types: new Set([...current.types, type])
          }))
          setSelection(null)
        }
      }
    ]
  }
  const graphItems = (): MenuItem[] => [
    { icon: 'fit', label: 'Fit to view', run: () => view.current?.fit() },
    ...(hidden === NOTHING_HIDDEN
      ? []
      : [
          {
            icon: 'shown' as const,
            label: 'Show everything',
            run: () => setHidden(NOTHING_HIDDEN)
          }
        ]),
    {
      icon: 'pipe',
      label: showUtilization ? 'Hide utilization' : 'Show utilization',
      run: () => setShowUtilization(!showUtilization)
    },
    { icon: 'image', label: 'Save as image', run: saveImage }
  ]
  const openMenu = ({ target, x, y }: MenuRequest) => {
    if (target) setSelection(target)
    const edge =
      target?.type === 'edge' &&
      visible.edges.find(({ id }) => id === target.id)
    setMenu({
      x,
      y,
      title: edge
        ? toWords(edge.data.type)
        : target
          ? nameOf(target.id)
          : 'Graph',
      items:
        target?.type === 'node'
          ? nodeItems(target.id)
          : target
            ? edgeItems(target.id)
            : graphItems()
    })
  }
  const closeMenu = useCallback(() => {
    setMenu(null)
    view.current?.focus()
  }, [])

  return (
    <div
      className="app"
      onKeyDown={(event) => {
        if (event.key === 'Escape') setRoute(null)
      }}
    >
      <header>
        <div className="brand">
          <Logo />
          <h1>Knowledge graph</h1>
        </div>
        <Search source={source} onOpen={openResult} />
        <div className="source">
          <span data-embed-hide>{source.name}</span>
          <button type="button" className="button quiet" onClick={startOver}>
            <Icon name="restart" size={16} />
            Start over
          </button>
        </div>
      </header>
      <aside className="sidebar" aria-label="Filters">
        <Filter
          title="Nodes"
          counts={kinds}
          hidden={hidden.kinds}
          onChange={(next) => setHidden({ ...hidden, kinds: next })}
          label={(kind) => (
            <>
              <KindIcon kind={kind} />
              {kind}
            </>
          )}
        />
        <Filter
          title="Relationships"
          counts={types}
          hidden={hidden.types}
          onChange={(next) => setHidden({ ...hidden, types: next })}
          label={(type) => (
            <>
              <span
                className={
                  pipeTypes.has(type) && showUtilization
                    ? 'line-sample pipe'
                    : 'line-sample'
                }
              />
              {toWords(type)}
            </>
          )}
        />
      </aside>
      <main>
        <div className="toolbar" role="toolbar" aria-label="View">
          <div className="tabs" role="radiogroup" aria-label="Layout">
            {LAYOUTS.map(({ type, label }) => (
              <label key={type}>
                <input
                  type="radio"
                  name="layout"
                  checked={arrangement.type === type}
                  onChange={() => arrange(type)}
                />
                {label}
              </label>
            ))}
          </div>
          <button
            type="button"
            className="button quiet"
            data-embed-hide
            aria-label="Utilization"
            aria-pressed={showUtilization}
            title="Draw relationships with a utilization as pipes. Orange from 90 %."
            onClick={() => setShowUtilization(!showUtilization)}
          >
            <Icon name="pipe" />
            <span>Utilization</span>
          </button>
          <button
            type="button"
            className="button quiet"
            data-embed-hide
            aria-label="Size by importance"
            aria-pressed={sizeByImportance}
            title="Larger nodes have a higher PageRank in the visible graph."
            onClick={() => setSizeByImportance(!sizeByImportance)}
          >
            <Icon name="importance" />
            <span>Importance</span>
          </button>
          <hr data-embed-hide />
          <button
            type="button"
            className="button quiet icon"
            aria-label="Fit to view"
            title="Fit to view"
            onClick={() => view.current?.fit()}
          >
            <Icon name="fit" />
          </button>
          <button
            type="button"
            className="button quiet icon"
            data-embed-hide
            aria-label="Save as image"
            title="Save as image"
            onClick={saveImage}
          >
            <Icon name="image" />
          </button>
        </div>
        <div className="canvas">
          <GraphView
            handle={view}
            graph={visible}
            arrangeKey={`${graph.nodes.length} ${hidden.focus ?? ''}`}
            arrangement={arrangement}
            selection={selection}
            path={path}
            showUtilization={showUtilization}
            sizeByImportance={sizeByImportance}
            onSelect={select}
            onExpand={load}
            onMenu={openMenu}
          />
          <div className="notices" role="status">
            {route && (
              <Notice
                action={route.to ? 'Clear path' : 'Cancel'}
                onAction={() => setRoute(null)}
              >
                {!route.to
                  ? `Select the node you want to reach from “${nameOf(route.from)}”.`
                  : path
                    ? `${path.edges.length} ${path.edges.length === 1 ? 'step' : 'steps'} from “${nameOf(route.from)}” to “${nameOf(route.to)}”.`
                    : `No path from “${nameOf(route.from)}” to “${nameOf(route.to)}” in the visible graph. Load more neighbors to extend it.`}
              </Notice>
            )}
            {(hidden.focus || hidden.nodes.size > 0) && (
              <Notice
                action="Show everything"
                onAction={() =>
                  setHidden({ ...hidden, focus: null, nodes: new Set() })
                }
              >
                {hidden.focus
                  ? `Only “${nameOf(hidden.focus)}” and its neighbors.`
                  : `${hidden.nodes.size} hidden ${hidden.nodes.size === 1 ? 'node' : 'nodes'}.`}
              </Notice>
            )}
          </div>
          <GraphMessage graph={graph} error={startError} onRetry={startOver} />
        </div>
      </main>
      <Inspector
        graph={graph}
        selection={selection}
        loads={loads}
        onShow={show}
        onExpand={load}
        onUtilization={(id, value) => {
          setUtilization((current) => new Map(current).set(id, value))
          setShowUtilization(true)
        }}
      />
      {menu && <ContextMenu menu={menu} onClose={closeMenu} />}
    </div>
  )
}

function Notice(props: { children: string; action: string; onAction(): void }) {
  return (
    <p>
      <span>{props.children}</span>
      <button type="button" className="button quiet" onClick={props.onAction}>
        {props.action}
      </button>
    </p>
  )
}

function GraphMessage(props: {
  graph: KnowledgeGraph
  error: string | undefined
  onRetry(): void
}) {
  if (props.error)
    return (
      <div className="graph-message" role="alert">
        <p>Could not load the graph. {props.error}</p>
        <button type="button" className="button" onClick={props.onRetry}>
          Try again
        </button>
      </div>
    )
  if (props.graph.nodes.length === 0)
    return (
      <div className="graph-message" role="status">
        Loading the graph…
      </div>
    )
  return null
}

function Filter(props: {
  title: string
  counts: ReadonlyMap<string, number>
  hidden: ReadonlySet<string>
  onChange(hidden: ReadonlySet<string>): void
  label(name: string): React.ReactNode
}) {
  return (
    <fieldset>
      <legend>{props.title}</legend>
      {[...props.counts].map(([name, count]) => (
        <label key={name}>
          <input
            type="checkbox"
            checked={!props.hidden.has(name)}
            onChange={(event) =>
              props.onChange(
                event.target.checked
                  ? without(props.hidden, name)
                  : new Set([...props.hidden, name])
              )
            }
          />
          <span className="name">{props.label(name)}</span>
          <small>{count}</small>
          <Icon name={props.hidden.has(name) ? 'hidden' : 'shown'} size={16} />
        </label>
      ))}
    </fieldset>
  )
}

function countBy<T>(items: readonly T[], key: (item: T) => string) {
  const counts = new Map<string, number>()
  for (const item of items)
    counts.set(key(item), (counts.get(key(item)) ?? 0) + 1)
  return counts
}

function without(set: ReadonlySet<string>, name: string): ReadonlySet<string> {
  return set.has(name) ? new Set([...set].filter((item) => item !== name)) : set
}
