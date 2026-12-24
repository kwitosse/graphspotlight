import type {
  GraphAnnotation,
  GraphAnnotations
} from '@graphspotlight/renderer'

export interface GraphAnnotationEditorOptions {
  readonly label?: string
  readonly onNavigate?: (annotation: GraphAnnotation) => void
}
function same(a: GraphAnnotation, b: GraphAnnotation): boolean {
  if (
    a.id !== b.id ||
    a.text !== b.text ||
    a.anchor.type !== b.anchor.type ||
    a.screenOffset?.x !== b.screenOffset?.x ||
    a.screenOffset?.y !== b.screenOffset?.y
  )
    return false
  if (a.anchor.type === 'world')
    return (
      b.anchor.type === 'world' &&
      a.anchor.position.x === b.anchor.position.x &&
      a.anchor.position.y === b.anchor.position.y
    )
  return (
    b.anchor.type !== 'world' && String(a.anchor.id) === String(b.anchor.id)
  )
}

/** One bounded draft, a full-text list, and native controls; never owns the graph. */
export function attachGraphAnnotationEditor(
  container: HTMLElement,
  registry: GraphAnnotations,
  options: GraphAnnotationEditorOptions = {}
): () => void {
  if (
    options.onNavigate !== undefined &&
    typeof options.onNavigate !== 'function'
  )
    throw new TypeError('Annotation navigation must be a function.')
  const document = container.ownerDocument,
    root = document.createElement('section')
  root.setAttribute('aria-label', options.label ?? 'Graph annotations')
  root.tabIndex = -1
  const list = document.createElement('ul')
  list.setAttribute('aria-label', 'All annotation texts')
  const form = document.createElement('div'),
    label = document.createElement('label'),
    textarea = document.createElement('textarea')
  const name = document.createElement('span')
  name.textContent = 'Annotation text'
  textarea.rows = 6
  textarea.maxLength = 65536
  textarea.disabled = true
  label.append(name, textarea)
  const button = (text: string) => {
    const value = document.createElement('button')
    value.type = 'button'
    value.textContent = text
    value.disabled = true
    return value
  }
  const save = button('Save annotation'),
    cancel = button('Cancel edit'),
    reload = button('Reload annotation'),
    remove = button('Delete annotation'),
    navigate = button('Show annotation anchor')
  const status = document.createElement('output')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')
  form.append(label, save, cancel, reload, remove)
  if (options.onNavigate) form.append(navigate)
  root.append(list, form, status)
  const rows = new Map<
    string,
    {
      element: HTMLLIElement
      text: HTMLPreElement
      button: HTMLButtonElement
      cleanup: () => void
    }
  >()
  let baseline: GraphAnnotation | null = null,
    stale = false,
    disposed = false
  const current = () =>
    baseline === null
      ? undefined
      : registry.getState().annotations.find((note) => note.id === baseline!.id)
  const dirty = () => baseline !== null && textarea.value !== baseline.text
  const controls = () => {
    textarea.disabled = baseline === null
    save.disabled = baseline === null || stale || !dirty()
    cancel.disabled = baseline === null
    reload.disabled = baseline === null
    remove.disabled = baseline === null || stale || current() === undefined
    navigate.disabled = baseline === null || current() === undefined
  }
  const load = (annotation: GraphAnnotation | null) => {
    baseline = annotation
    stale = false
    textarea.value = annotation?.text ?? ''
    name.textContent = annotation
      ? `Annotation text: ${annotation.id}`
      : 'Annotation text'
    controls()
  }
  const announceError = (error: unknown) => {
    status.value =
      error instanceof Error ? error.message : 'Annotation operation failed.'
  }
  const render = () => {
    const state = registry.getState(),
      ids = new Set(state.annotations.map((note) => note.id))
    for (const [id, row] of rows)
      if (!ids.has(id)) {
        const hadFocus = row.element.contains(document.activeElement)
        row.cleanup()
        row.element.remove()
        rows.delete(id)
        if (hadFocus) {
          if (baseline !== null) {
            textarea.disabled = false
            textarea.focus()
          } else root.focus()
        }
      }
    for (const annotation of state.annotations) {
      let row = rows.get(annotation.id)
      if (!row) {
        const element = document.createElement('li'),
          text = document.createElement('pre'),
          edit = document.createElement('button')
        edit.type = 'button'
        edit.textContent = `Edit annotation ${annotation.id}`
        const select = () => {
          if (baseline?.id !== annotation.id && dirty()) {
            status.value =
              'Save or cancel the current draft before editing another note.'
            return
          }
          const latest = registry
            .getState()
            .annotations.find((note) => note.id === annotation.id)
          if (!latest) return
          if (baseline?.id === annotation.id && (dirty() || stale)) {
            textarea.focus()
            return
          }
          load(latest)
          status.value = `Editing annotation ${latest.id}.`
          textarea.focus()
        }
        edit.addEventListener('click', select)
        element.append(text, edit)
        list.append(element)
        row = {
          element,
          text,
          button: edit,
          cleanup: () => edit.removeEventListener('click', select)
        }
        rows.set(annotation.id, row)
      }
      if (row.text.textContent !== annotation.text)
        row.text.textContent = annotation.text
    }
    if (baseline !== null) {
      const latest = current()
      if (latest === undefined || !same(latest, baseline)) {
        if (dirty() || stale) {
          stale = true
          status.value = latest
            ? 'Changed elsewhere. Draft retained; reload before saving.'
            : 'Deleted elsewhere. Draft retained; reload or cancel to discard it.'
        } else {
          load(latest ?? null)
          status.value = latest
            ? 'Annotation reloaded after an external change.'
            : 'Annotation was deleted elsewhere.'
        }
      }
    }
    controls()
  }
  const onInput = () => {
    controls()
  }
  const onSave = () => {
    const latest = current()
    if (!baseline || !latest || stale || !same(latest, baseline)) {
      stale = true
      status.value = 'Changed elsewhere. Reload before saving.'
      controls()
      return
    }
    const draft = textarea.value
    try {
      registry.upsert({ ...latest, text: draft })
      load(current() ?? null)
      status.value = 'Annotation saved.'
    } catch (error) {
      const committed = current()
      if (
        committed?.text === draft &&
        same({ ...committed, text: latest.text }, latest)
      ) {
        load(committed)
        status.value =
          'Annotation saved, but an observer failed. ' +
          (error instanceof Error ? error.message : '')
      } else announceError(error)
    }
    controls()
  }
  const onReload = () => {
    load(current() ?? null)
    status.value = 'Committed annotation reloaded; draft discarded.'
  }
  const onDelete = () => {
    const latest = current()
    if (!baseline || !latest || stale || !same(latest, baseline)) {
      stale = true
      status.value = 'Changed elsewhere. Reload before deleting.'
      controls()
      return
    }
    try {
      registry.remove(latest.id)
      load(null)
      status.value = 'Annotation deleted.'
    } catch (error) {
      if (!current()) load(null)
      announceError(error)
    }
  }
  const onNavigate = () => {
    const latest = current()
    if (latest)
      try {
        options.onNavigate?.(latest)
      } catch (error) {
        announceError(error)
      }
  }
  const onKey = (event: KeyboardEvent) => {
    // Escape in an input method only cancels its composition.
    if (event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      onReload()
    }
  }
  textarea.addEventListener('input', onInput)
  textarea.addEventListener('keydown', onKey)
  save.addEventListener('click', onSave)
  cancel.addEventListener('click', onReload)
  reload.addEventListener('click', onReload)
  remove.addEventListener('click', onDelete)
  navigate.addEventListener('click', onNavigate)
  const cleanup = (unsubscribe: () => void) => {
    if (disposed) return
    disposed = true
    const errors: unknown[] = []
    const actions = [
      unsubscribe,
      ...[...rows.values()].map((row) => row.cleanup),
      () => textarea.removeEventListener('input', onInput),
      () => textarea.removeEventListener('keydown', onKey),
      () => save.removeEventListener('click', onSave),
      () => cancel.removeEventListener('click', onReload),
      () => reload.removeEventListener('click', onReload),
      () => remove.removeEventListener('click', onDelete),
      () => navigate.removeEventListener('click', onNavigate),
      () => root.remove()
    ]
    for (const action of actions)
      try {
        action()
      } catch (error) {
        errors.push(error)
      }
    rows.clear()
    baseline = null
    if (errors.length)
      throw new AggregateError(errors, 'Annotation editor cleanup failed.')
  }
  let unsubscribe = () => {}
  try {
    render()
    unsubscribe = registry.subscribe(render)
    container.append(root)
  } catch (error) {
    try {
      cleanup(unsubscribe)
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'Annotation editor mounting failed.'
      )
    }
    throw error
  }
  return () => cleanup(unsubscribe)
}
