import {
  captureSavedView,
  parseSavedView,
  restoreSavedView,
  type GraphEngine
} from '@graphspotlight/engine'
import { attachGraphAnnotationEditor } from '@graphspotlight/interactions'
import {
  createGraphAnnotations,
  createGraphAnnotationLayer,
  parseGraphAnnotations,
  type CanvasGraphRenderer,
  type GraphAnnotationAnchor
} from '@graphspotlight/renderer'

/** Optional demo; annotations remain an app-owned document alongside saved views. */
export function attachAnnotationsDemo(
  engine: GraphEngine,
  renderer: CanvasGraphRenderer,
  host: HTMLElement
): () => void {
  const document = host.ownerDocument,
    root = document.createElement('section')
  root.setAttribute('aria-label', 'Annotation controls')
  const notes = createGraphAnnotations()
  const status = document.createElement('output')
  status.setAttribute('aria-live', 'polite')
  const field = <T extends HTMLElement>(label: string, element: T): T => {
    const wrapper = document.createElement('label')
    wrapper.append(label, element)
    root.append(wrapper)
    return element
  }
  const id = field('Note ID', document.createElement('input'))
  id.value = 'note-1'
  const type = field('Anchor kind', document.createElement('select'))
  for (const value of ['node', 'edge', 'world']) {
    const option = document.createElement('option')
    option.value = value
    option.textContent = value
    type.append(option)
  }
  const owner = field('Source owner ID', document.createElement('input'))
  owner.value = 'ingest'
  const x = field('World x', document.createElement('input')),
    y = field('World y', document.createElement('input'))
  x.type = 'number'
  y.type = 'number'
  x.value = '0'
  y.value = '0'
  const text = field('New annotation text', document.createElement('textarea'))
  text.value = 'Investigation note'
  text.maxLength = 65536
  const envelope = field(
    'Saved view and annotation JSON',
    document.createElement('textarea')
  )
  envelope.rows = 5
  const action = (label: string, run: () => void) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    const listener = () => {
      try {
        run()
      } catch (error) {
        status.value = error instanceof Error ? error.message : String(error)
      }
    }
    button.addEventListener('click', listener)
    root.append(button)
    return () => button.removeEventListener('click', listener)
  }
  const anchor = (): GraphAnnotationAnchor => {
    if (type.value === 'world') {
      if (!x.value.trim() || !y.value.trim())
        throw new Error('Both world coordinates are required.')
      return {
        type: 'world',
        position: { x: Number(x.value), y: Number(y.value) }
      }
    }
    return { type: type.value === 'edge' ? 'edge' : 'node', id: owner.value }
  }
  const actions = [
    action('Create annotation', () => {
      if (notes.getState().annotations.some((note) => note.id === id.value))
        throw new Error(
          'Choose a new annotation ID or reanchor the existing note.'
        )
      notes.upsert({
        id: id.value,
        text: text.value,
        anchor: anchor(),
        screenOffset: { x: 0, y: -60 }
      })
      status.value = 'Annotation created. Graph data and layout are unchanged.'
      status.dataset.sourceVersion = String(engine.snapshot().version)
    }),
    action('Reanchor annotation', () => {
      const existing = notes
        .getState()
        .annotations.find((note) => note.id === id.value)
      if (!existing)
        throw new Error('The note ID must identify an existing annotation.')
      notes.upsert({ ...existing, anchor: anchor() })
      status.value = 'Annotation reanchored explicitly.'
    }),
    action('Capture view and notes', () => {
      envelope.value = JSON.stringify({
        view: captureSavedView(engine),
        annotations: notes.capture()
      })
      status.value = 'Separate view and annotation documents captured.'
    }),
    action('Restore view and notes', () => {
      if (envelope.value.length > 4000000)
        throw new Error('Envelope exceeds its pre-parse limit.')
      const input = JSON.parse(envelope.value) as {
        view: unknown
        annotations: unknown
      }
      const view = parseSavedView(input.view),
        annotations = parseGraphAnnotations(input.annotations)
      // Preflight both documents. SavedView reports any partial publication;
      // notes are replaced only after that independent restore succeeds.
      restoreSavedView(engine, view)
      notes.replace(annotations.annotations)
      status.value =
        'View restored, then notes replaced. No cross-controller atomicity is implied.'
    })
  ]
  const measurement = document.createElement('canvas').getContext('2d')
  if (!measurement)
    throw new Error('Annotation export requires a 2D text measurer.')
  const layer = createGraphAnnotationLayer({
    id: 'investigation-notes',
    registry: notes,
    sourceContext: () => ({
      source: engine.snapshot(),
      view: engine.viewSnapshot()
    }),
    measureText(value, style) {
      measurement.font = `normal ${style.fontSize}px ${style.fontFamily}`
      measurement.direction = style.direction ?? 'ltr'
      return measurement.measureText(value)
    }
  })
  const handle = renderer.addLayer(layer)
  const editor = document.createElement('div')
  root.append(editor, status)
  host.append(root)
  const detachEditor = attachGraphAnnotationEditor(editor, notes, {
    onNavigate(note) {
      const target =
        note.anchor.type === 'world'
          ? note.anchor.position
          : note.anchor.type === 'node'
            ? engine.store.getNode(note.anchor.id)?.position
            : undefined
      if (!target) {
        status.value = 'This anchor has no directly navigable source position.'
        return
      }
      engine.setViewport({ center: target })
    }
  })
  let disposed = false
  void document.fonts?.ready.then(() => {
    if (!disposed) layer.invalidateMeasurements()
  })
  const unsubscribe = notes.subscribe(() => {
    status.dataset.annotations = JSON.stringify(notes.capture())
  })
  return () => {
    if (disposed) return
    disposed = true
    const errors: unknown[] = []
    for (const cleanup of [
      unsubscribe,
      detachEditor,
      () => handle.dispose(),
      ...actions,
      () => root.remove()
    ])
      try {
        cleanup()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length)
      throw new AggregateError(errors, 'Annotation example cleanup failed.')
  }
}
