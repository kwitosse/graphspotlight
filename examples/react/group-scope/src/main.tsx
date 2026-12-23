import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  createGroupBackgroundLayer,
  type GraphEngine
} from '@graphspotlight/engine'
import {
  createGroupScopeController,
  type GroupScopeController,
  type GroupScopeState
} from '../../../shared/group-scope.js'
import {
  groupScopeFilterOptions,
  groupScopeGraph,
  groupScopeGroups,
  groupScopeTheme,
  hideDeprecatedFilter,
  type ScopeService
} from '../../../shared/group-scope-data.js'
import {
  attachGroupScopeInput,
  describeBoundaryEdge
} from '../../../shared/group-scope-demo.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import '../../../shared/group-scope.css'
import '../../../shared/plain-frame.css'

// The Storybook frame opens with every team closed and without group boxes.
const embedded = document.documentElement.dataset.storybookEmbed !== undefined

type Engine = GraphEngine<ScopeService, unknown>
type Scope = GroupScopeController<ScopeService, unknown>

/** Thin binding: React renders controller state; the controller owns logic. */
function useGroupScope(scope: Scope | null): GroupScopeState | null {
  return React.useSyncExternalStore(
    React.useCallback(
      (notify: () => void) => scope?.subscribe(notify) ?? (() => {}),
      [scope]
    ),
    () => scope?.getState() ?? null
  )
}

function Breadcrumb({
  scope,
  state
}: {
  scope: Scope
  state: GroupScopeState
}) {
  const crumbs = [
    { groupId: null as string | null, label: 'Overview' },
    ...state.path
  ]
  return (
    <nav className="scope-breadcrumb frame-toolbar" aria-label="Group path">
      <ol>
        {crumbs.map((crumb, index) => (
          <li key={crumb.groupId ?? '(overview)'}>
            {index === crumbs.length - 1 ? (
              <span aria-current="location">{crumb.label}</span>
            ) : (
              <button type="button" onClick={() => scope.goTo(crumb.groupId)}>
                {crumb.label}
              </button>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}

function App() {
  const graph = React.useMemo(groupScopeGraph, [])
  const surface = React.useRef<HTMLDivElement | null>(null)
  const renderer = React.useRef<CanvasGraphRenderer<
    ScopeService,
    unknown
  > | null>(null)
  const [engine, setEngine] = React.useState<Engine | null>(null)
  const [scope, setScope] = React.useState<Scope | null>(null)
  const [announcement, setAnnouncement] = React.useState('')
  const [saved, setSaved] = React.useState<unknown>(null)
  const [reloaded, setReloaded] = React.useState(false)
  const state = useGroupScope(scope)

  const factory = React.useCallback(() => {
    renderer.current = new DemoShellRenderer<ScopeService, unknown>({
      labels: { minZoom: 0.2 }
    })
    return renderer.current
  }, [])
  const ready = React.useCallback((api: GraphRef<ScopeService, unknown>) => {
    const next = api.getEngine()!
    if (!embedded)
      renderer.current!.addLayer(
        createGroupBackgroundLayer({ snapshot: () => next.viewSnapshot() })
      )
    next.setViewConfiguration([hideDeprecatedFilter], {
      groups: groupScopeGroups,
      collapsedGroupIds: embedded
        ? ['payments', 'identity', 'data', 'storefront', 'operations']
        : ['platform', 'storefront']
    })
    api.fitToView({ padding: 80 })
    setEngine(next)
    setScope(
      createGroupScopeController(next, {
        groups: groupScopeGroups,
        savedView: groupScopeFilterOptions
      })
    )
  }, [])
  React.useEffect(() => {
    if (!engine || !scope || !surface.current) return
    const stop = attachGroupScopeInput(
      surface.current,
      engine,
      scope,
      setAnnouncement
    )
    return () => {
      stop()
      scope.dispose()
    }
  }, [engine, scope])
  React.useEffect(() => {
    if (state) setAnnouncement(state.message)
  }, [state])

  const labels = React.useMemo(
    () =>
      new Map(
        graph.nodes.map((node) => [
          String(node.id),
          node.label ?? String(node.id)
        ])
      ),
    [graph]
  )
  const hiding =
    engine
      ?.getViewConfiguration()
      .filters.some((filter) => filter.id === hideDeprecatedFilter.id) ?? true
  const members =
    engine && state
      ? state.scope === null
        ? engine
            .viewSnapshot()
            .nodes.filter(
              (_node, index) =>
                engine.viewSnapshot().provenance.nodes[index]?.kind !== 'group'
            )
        : engine
            .viewSnapshot()
            .nodes.filter((node) => state.visibleMemberIds.includes(node.id))
      : []

  return (
    <main className="frame-page">
      <h1 data-embed-hide>Step inside a group in React</h1>
      <p data-embed-hide>
        Same controller as the Vanilla example. React only renders its state and
        forwards button presses.
      </p>
      {scope && state ? <Breadcrumb scope={scope} state={state} /> : null}
      <div className="scope-toolbar" data-embed-hide>
        <button
          type="button"
          disabled={!state || state.depth === 0}
          onClick={() => scope?.back()}
        >
          Back
        </button>
        <button
          type="button"
          aria-pressed={hiding}
          onClick={() =>
            scope?.setUserFilters(hiding ? [] : [hideDeprecatedFilter])
          }
        >
          Hide deprecated services
        </button>
      </div>
      <div role="status" aria-live="polite" className="frame-status">
        <p>{announcement}</p>
        {state?.notices.map((notice) => (
          <p key={notice} className="scope-notice">
            {notice}
          </p>
        ))}
      </div>
      <div className="scope-layout frame-stage">
        <div
          ref={surface}
          className="scope-graph frame-graph"
          data-scope={state?.scope?.groupId ?? ''}
          data-scope-status={state?.status ?? ''}
          aria-label="Service graph. Arrow keys move focus, Enter opens a focused group, Escape goes back. Double-click a group to open it."
        >
          <Graph
            graph={graph}
            theme={groupScopeTheme}
            rendererFactory={factory}
            onReady={ready}
            interactive={false}
            style={{ width: '100%', height: '100%' }}
          />
        </div>
        <section
          className="scope-panel"
          data-embed-hide
          aria-label="Text navigation"
        >
          <h2>Groups here</h2>
          <ul>
            {state?.children.length ? (
              state.children.map((child) => (
                <li key={child.groupId}>
                  <button
                    type="button"
                    onClick={() => scope?.enter(child.groupId)}
                  >
                    Open {child.label} ({child.visibleMemberCount} of{' '}
                    {child.memberCount} visible)
                  </button>
                </li>
              ))
            ) : (
              <li>No sub-groups.</li>
            )}
          </ul>
          <h2>Visible services</h2>
          <ul>
            {members.length ? (
              members.map((node) => (
                <li key={node.key}>{node.label ?? node.key}</li>
              ))
            ) : (
              <li>{state?.message}</li>
            )}
          </ul>
          <h2>Relationships across the border</h2>
          <ul>
            {!state || state.scope === null ? (
              <li>Open a group to list them.</li>
            ) : state.boundaryEdges.length ? (
              state.boundaryEdges.map((edge) => (
                <li key={String(edge.edgeId)}>
                  {describeBoundaryEdge(edge, labels)}
                </li>
              ))
            ) : (
              <li>None visible with current filters.</li>
            )}
          </ul>
        </section>
      </div>
      <div
        className="scope-toolbar scope-secondary-actions"
        data-embed-hide
        role="group"
        aria-label="Navigation snapshots"
      >
        <button
          type="button"
          onClick={() => {
            if (!scope) return
            setSaved(JSON.parse(JSON.stringify(scope.capture())))
            setAnnouncement('Navigation saved as JSON.')
          }}
        >
          Save navigation
        </button>
        <button
          type="button"
          disabled={saved === null}
          onClick={() => scope?.restore(saved)}
        >
          Restore navigation
        </button>
        <button
          type="button"
          disabled={reloaded}
          onClick={() => {
            scope?.setGroups(
              groupScopeGroups.filter((group) => group.id !== 'payments')
            )
            setReloaded(true)
          }}
        >
          Reload groups without Payments
        </button>
      </div>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
