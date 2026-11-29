import {
  attachGraphResultList,
  createGraphExploration
} from '@graphspotlight/interactions'
import type { GraphEngine, SavedViewOptions } from '@graphspotlight/engine'
import {
  captureSavedQueryView,
  restoreSavedQueryView
} from './saved-query-view.js'
import {
  queryGraph,
  projectGraphQuery,
  parseGraphQuery,
  stringifyGraphQuery,
  validateGraphQuery,
  type GraphQueryRecipe,
  type GraphQueryResult
} from '@graphspotlight/analytics'

export const initialGraphQuery: GraphQueryRecipe = {
  version: 1,
  scope: 'visible',
  where: {
    kind: 'and',
    conditions: [
      { kind: 'attribute', field: 'team', op: 'eq', value: 'Platform' },
      {
        kind: 'or',
        conditions: [
          { kind: 'attribute', field: 'risk', op: 'gte', value: 2 },
          { kind: 'attribute', field: 'risk', op: 'missing' }
        ]
      }
    ]
  },
  hops: { direction: 'out', minDepth: 1, maxDepth: 2 }
}
/** App-owned controls, recipes and saved-view codec; engine remains canonical. */
export function attachGraphQueryBuilder<N, E>(
  container: HTMLElement,
  engine: GraphEngine<N, E>,
  viewOptions: SavedViewOptions<N, E> = {}
) {
  let recipe = validateGraphQuery(initialGraphQuery),
    result: GraphQueryResult | null = null
  let controller = new AbortController(),
    generation = 0,
    destroyed = false,
    refreshing = false,
    refreshPending = false
  container.innerHTML = `<section aria-label="Saved graph query builder">
    <h2>Saved graph queries</h2><p>Filters are not authorization. Only query data you may access. Paths retain original IDs; synthetic groups are excluded.</p>
    <button data-preview>Preview query</button><button data-cancel>Cancel</button><button data-reset>Reset</button>
    <p role="status" aria-live="polite" data-query-status>No preview yet.</p><div data-matches></div>
    <form><label>Scope <select name="scope"><option value="visible">Visible original items</option><option value="source">Source graph</option></select></label>
    <fieldset><legend>Add typed attribute condition</legend>
    <label>Join <select name="join"><option value="and">AND</option><option value="or">OR</option></select></label>
    <label>Attribute <input name="field" maxlength="128" value="team" required></label>
    <label>Operator <select name="op"><option value="eq">Equals</option><option value="gte">Number at least</option><option value="contains">String contains</option><option value="missing">Missing</option></select></label>
    <label>JSON scalar value <input name="value" maxlength="258" value='"Platform"'></label><button type="submit">Add condition</button></fieldset>
    <fieldset><legend>Bounded hops</legend><label><input name="hops" type="checkbox" checked>Expand paths</label>
    <label>Direction <select name="direction"><option value="out">Outgoing</option><option value="in">Incoming</option><option value="both">Both</option></select></label>
    <label>Minimum hops <input name="min" type="number" min="0" max="8" value="1"></label><label>Maximum hops <input name="max" type="number" min="0" max="8" value="2"></label></fieldset></form>
    <h3>Active conditions</h3><pre data-conditions></pre>
    <label>Local query recipe JSON <textarea rows="10" data-json></textarea></label>
    <button data-save>Save recipe</button><button data-restore>Restore recipe</button>
    <label>Local view and query JSON <textarea rows="8" data-view-json></textarea></label>
    <button data-save-view>Save view and query</button><button data-restore-view>Restore view and query</button>
    <p>Save stays in this page. Copy JSON to retain it. Restore validates before changing the builder and does not run the query.</p></section>`
  const find = <T extends HTMLElement>(selector: string) =>
    container.querySelector<T>(selector)!
  const form = find<HTMLFormElement>('form'),
    status = find<HTMLElement>('[data-query-status]'),
    json = find<HTMLTextAreaElement>('[data-json]'),
    viewJson = find<HTMLTextAreaElement>('[data-view-json]')
  const control = (name: string) =>
    form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement
  const exploration = createGraphExploration(engine)
  const presenter = attachGraphResultList(find('[data-matches]'), {
    label: 'Query match targets and path evidence',
    onActivate(target) {
      exploration.focus(target)
      exploration.select(target)
    }
  })
  const message = (text: string) => {
    status.textContent = text
  }
  const clearHighlights = () => {
    const state = engine.getInteractionState()
    if (state.highlightedNodeIds.length || state.highlightedEdgeIds.length)
      engine.setInteractionState({
        ...state,
        highlightedNodeIds: [],
        highlightedEdgeIds: []
      })
  }
  const invalidateSession = () => {
    generation++
    controller.abort()
    controller = new AbortController()
    result = null
    presenter.update({ status: 'idle', message: '', rows: [] })
  }
  const cancel = () => {
    invalidateSession()
    clearHighlights()
  }
  const sync = () => {
    control('scope').value = recipe.scope
    ;(control('hops') as HTMLInputElement).checked = recipe.hops !== null
    control('direction').value = recipe.hops?.direction ?? 'out'
    control('min').value = String(recipe.hops?.minDepth ?? 0)
    control('max').value = String(recipe.hops?.maxDepth ?? 2)
    find('[data-conditions]').textContent = JSON.stringify(
      recipe.where,
      null,
      2
    )
  }
  const read = () =>
    validateGraphQuery({
      ...recipe,
      scope: control('scope').value,
      hops: (control('hops') as HTMLInputElement).checked
        ? {
            direction: control('direction').value,
            minDepth: Number(control('min').value),
            maxDepth: Number(control('max').value)
          }
        : null
    })
  const reportError = (error: unknown) => {
    message(`Error: ${error instanceof Error ? error.message : String(error)}`)
  }
  const attempt = (action: () => void) => {
    try {
      action()
    } catch (error) {
      cancel()
      reportError(error)
    }
  }
  const apply = (next: GraphQueryRecipe) => {
    cancel()
    recipe = next
    sync()
    message('Recipe validated. Preview to compute results.')
  }
  const refreshOnce = () => {
    if (!result || destroyed) return
    const intent = generation
    const view = engine.getViewState()
    const projected = projectGraphQuery(
      result,
      engine.snapshot(),
      view.status === 'current' ? view.snapshot : null,
      controller.signal
    )
    const current = engine.getInteractionState()
    if (
      JSON.stringify([
        current.highlightedNodeIds,
        current.highlightedEdgeIds
      ]) !==
      JSON.stringify([
        projected.highlightedNodeIds,
        projected.highlightedEdgeIds
      ])
    )
      engine.setInteractionState({
        ...current,
        highlightedNodeIds: projected.highlightedNodeIds,
        highlightedEdgeIds: projected.highlightedEdgeIds
      })
    if (intent !== generation || !result) return
    const keys = new Set(
      view.status === 'current'
        ? view.snapshot.nodes.map((node) => node.key)
        : []
    )
    presenter.update({
      status: projected.staleReason
        ? 'stale'
        : result.status !== 'complete'
          ? 'error'
          : result.matches.length
            ? 'ready'
            : 'empty',
      message: projected.message,
      rows: result.matches.map((match) => ({
        key: JSON.stringify([match.rootId, match.targetId]),
        target: { type: 'node', nodeId: match.targetId },
        label: `Root ${String(match.rootId)} → target ${String(match.targetId)}`,
        description: `Path nodes: ${match.nodeIds.join(', ')}. Exact edges: ${match.edgeIds.join(', ') || 'none'}.`,
        available: !projected.staleReason && keys.has(String(match.targetId)),
        unavailableReason: projected.staleReason
          ? projected.message
          : !keys.has(String(match.targetId))
            ? 'Original target hidden by the current view.'
            : null
      }))
    })
    message(projected.message)
  }
  const refresh = () => {
    if (destroyed) return
    if (refreshing) {
      refreshPending = true
      return
    }
    refreshing = true
    try {
      for (let pass = 0; pass < 16; pass++) {
        refreshPending = false
        refreshOnce()
        if (!refreshPending || destroyed) return
      }
      cancel()
      message(
        'Query publication did not settle; highlights cleared. Preview again.'
      )
    } finally {
      refreshing = false
      refreshPending = false
    }
  }
  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault()
    attempt(() => {
      const op = control('op').value
      const clause = {
        kind: 'attribute',
        field: control('field').value,
        op,
        ...(op === 'missing'
          ? {}
          : { value: JSON.parse(control('value').value) as unknown })
      }
      apply(
        validateGraphQuery({
          ...read(),
          where: {
            kind: control('join').value,
            conditions: [recipe.where, clause]
          }
        })
      )
    })
  }
  form.addEventListener('submit', onSubmit)
  const onChange = () =>
    attempt(() => {
      apply(read())
    })
  for (const name of ['scope', 'hops', 'direction', 'min', 'max'])
    control(name).addEventListener('change', onChange)
  const actions: Record<string, () => void> = {
    preview: () =>
      attempt(() => {
        const next = read()
        cancel()
        recipe = next
        sync()
        const view = engine.getViewState()
        if (view.status !== 'current')
          throw new Error('View unavailable; resolve the filter error first.')
        const source = engine.snapshot(),
          visible = view.snapshot,
          intent = generation,
          signal = controller.signal
        message('Preview queued. Cancel stops this request before computation.')
        window.setTimeout(() => {
          if (destroyed || intent !== generation || signal.aborted) return
          attempt(() => {
            const computed = queryGraph(source, visible, next, { signal })
            if (destroyed || intent !== generation || signal.aborted) return
            result = computed
            refresh()
          })
        }, 0)
      }),
    cancel: () => {
      cancel()
      message('Cancelled. Highlights cleared.')
    },
    reset: () => apply(validateGraphQuery(initialGraphQuery)),
    save: () => {
      json.value = stringifyGraphQuery(read())
      message('Validated recipe saved locally in JSON.')
    },
    restore: () => {
      let next: GraphQueryRecipe
      try {
        next = parseGraphQuery(json.value)
      } catch (error) {
        reportError(error)
        return
      }
      apply(next)
    },
    'save-view': () => {
      viewJson.value = JSON.stringify(
        captureSavedQueryView(engine, read(), viewOptions),
        null,
        2
      )
      message('View and validated query saved locally.')
    },
    'restore-view': () => {
      let restoreStarted = false
      try {
        restoreSavedQueryView(
          engine,
          viewJson.value,
          {
            begin() {
              restoreStarted = true
              invalidateSession()
            },
            apply(next) {
              recipe = next
              sync()
            }
          },
          viewOptions
        )
      } catch (error) {
        if (restoreStarted) throw error
        reportError(error)
        return
      }
      message('View and query restored. Preview to recompute.')
    }
  }
  const onClick = (event: MouseEvent) => {
    const target = event.target
    if (!(target instanceof HTMLButtonElement)) return
    const key = Object.keys(actions).find((name) =>
      target.hasAttribute(`data-${name}`)
    )
    if (key) attempt(actions[key])
  }
  container.addEventListener('click', onClick)
  const unsubscribe = engine.onAny(refresh)
  const lifecycle = engine.onAnyLifecycle((event) => {
    if (event.type === 'view:changed' || event.type === 'view:error') refresh()
  })
  sync()
  return {
    dispose() {
      if (destroyed) return
      cancel()
      destroyed = true
      unsubscribe()
      lifecycle()
      presenter.dispose()
      exploration.destroy()
      form.removeEventListener('submit', onSubmit)
      container.removeEventListener('click', onClick)
      container.replaceChildren()
    }
  }
}
