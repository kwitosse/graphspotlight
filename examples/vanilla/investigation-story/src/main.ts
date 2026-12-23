import {
  createGraphEngine,
  createSavedViewHistory,
  type GraphViewFilter
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  createGraphAnnotationLayer,
  createGraphAnnotations,
  createViewport,
  type CanvasGraphRenderer,
  type GraphAnnotation
} from '@graphspotlight/renderer'
import sampleStory from '../../../shared/investigation-story.sample.json' with { type: 'json' }
import {
  investigationGraph,
  type InvestigationEdge,
  type InvestigationNode
} from '../../../shared/investigation-data.js'
import {
  captureStoryStep,
  createInvestigationStory,
  createInvestigationStoryPlayer,
  diagnoseInvestigationStory,
  parseInvestigationStory,
  serializeInvestigationStory,
  type InvestigationStory,
  type InvestigationStoryPlayer,
  type InvestigationStoryStep,
  type StoryIssue,
  type StoryNavigation
} from '../../../shared/investigation-story.js'
import {
  originalRevision,
  retiredLedgerGraph,
  retiredLedgerRevision,
  storyDatasetId,
  storySavedViewOptions,
  teamFilterCodecId
} from '../../../shared/investigation-story-fixture.js'
import {
  createExampleStateLayer,
  exampleInteractionStyles
} from '../../../shared/graph-state-recipe.js'
import { ProductRenderer } from '../../../shared/product-renderer.js'
import { productMode, productPaint } from '../../../shared/product-paint.js'
import '../../../shared/product.css'
import './style.css'

type N = InvestigationNode
type E = InvestigationEdge

const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T
const surface = $('graph')
const embedded = document.documentElement.dataset.storybookEmbed !== undefined
const paint = productPaint()
// ProductRenderer only repaints the page colour; it is data-type agnostic.
const renderer = new ProductRenderer({
  labels: { mode: 'all', minZoom: 0 }
}) as unknown as CanvasGraphRenderer<N, E>
const engine = createGraphEngine<N, E>({
  graph: investigationGraph,
  renderer,
  viewport: createViewport({
    width: surface.clientWidth || 640,
    height: surface.clientHeight || 420,
    center: { x: 0, y: 40 },
    // Keep both outer columns and the two-line sandbox label in the opening view.
    // Saved step cameras still apply verbatim when the reader navigates.
    zoom: Math.max(
      0.1,
      Math.min(
        0.85,
        ((surface.clientWidth || 640) - 96) / 480,
        ((surface.clientHeight || 420) - 102) / 320
      )
    )
  }),
  theme: {
    backgroundColor: paint.page,
    node: { radius: 20, stroke: paint.outline },
    edge: { stroke: paint.edge },
    label: { fill: paint.text, fontSize: 12, maxWidth: 96, maxLines: 2 }
  },
  interactionStyles: exampleInteractionStyles
})
const teamFill: Record<string, string> = {
  Experience: '#4f46e5',
  Platform: '#0f766e',
  Commerce: '#b45309',
  Data: '#7c3aed',
  Sandbox: '#6b7280'
}
engine.setStyleRules({
  nodes: Object.entries(teamFill).map(([team, fill]) => ({
    id: `team-${team}`,
    when: (node) => node.data?.team === team,
    appearance: { node: { fill } }
  })),
  edges: [{ id: 'hide-edge-ids', appearance: { label: { visible: false } } }]
})
engine.mount(surface)
const detachInput = attachGraphInput(surface, engine, renderer)
const stateLayer = renderer.addLayer(
  createExampleStateLayer<N>(() => productMode() === 'dark')
)

const notes = createGraphAnnotations()
const measurement = document.createElement('canvas').getContext('2d')!
// The layer draws centered text, so its extents must be measured that way too.
measurement.textAlign = 'center'
const noteLayer = renderer.addLayer(
  createGraphAnnotationLayer({
    id: 'story-notes',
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
)

const savedView = storySavedViewOptions()
// The one history engine: story steps are recorded here like any other view.
const history = createSavedViewHistory(engine, savedView)
let data = { revision: originalRevision, graph: investigationGraph }
let story: InvestigationStory | null = null
let player: InvestigationStoryPlayer | null = null
let pending: number | null = null

const storyRoot = $('story')
const diagnosisBox = $('diagnosis')
const stepList = $<HTMLOListElement>('steps')
const stepTitle = $('step-title')
const stepText = $('step-text')
const summary = $<HTMLDListElement>('step-summary')
const confirmBox = $('confirm')
const previous = $<HTMLButtonElement>('previous')
const next = $<HTMLButtonElement>('next')
const reset = $<HTMLButtonElement>('reset')

const datasetOptions = () => ({
  dataset: { id: storyDatasetId, revision: data.revision },
  savedView
})
function publishState() {
  storyRoot.dataset.sourceVersion = String(engine.snapshot().version)
  storyRoot.dataset.notesRevision = String(notes.getState().revision)
  const camera = engine.getViewport()
  storyRoot.dataset.camera = `${camera.center.x.toFixed(1)},${camera.center.y.toFixed(1)}@${camera.zoom.toFixed(3)}`
  storyRoot.dataset.historyEntries = String(history.getState().entries.length)
  $('data-state').textContent =
    `${data.revision}: ${engine.snapshot().nodes.length} services, ${engine.snapshot().edges.length} connections.`
}
function issueList(issues: readonly StoryIssue[]) {
  const list = document.createElement('ul')
  list.className = 'issues'
  for (const issue of issues) {
    const item = document.createElement('li')
    item.dataset.code = issue.code
    item.dataset.severity = issue.severity
    item.textContent = `${issue.severity === 'blocking' ? 'Cannot restore' : 'Changed'}: ${issue.message}`
    list.append(item)
  }
  return list
}
function say(text: string, issues: readonly StoryIssue[] = []) {
  const line = document.createElement('p')
  line.textContent = text
  diagnosisBox.replaceChildren(
    line,
    ...(issues.length ? [issueList(issues)] : [])
  )
}
function renderSteps() {
  if (!story) {
    stepList.replaceChildren()
    return
  }
  const diagnosis = diagnoseInvestigationStory(story, engine, datasetOptions())
  storyRoot.dataset.status = diagnosis.status
  const index = player?.getState().index ?? -1
  stepList.replaceChildren(
    ...story.steps.map((step, i) => {
      const item = document.createElement('li')
      const button = document.createElement('button')
      const status = diagnosis.steps[i]!.status
      button.type = 'button'
      button.dataset.status = status
      button.textContent = step.title
      const badge = document.createElement('span')
      badge.className = 'badge'
      badge.textContent =
        status === 'ready'
          ? ''
          : status === 'stale'
            ? 'changed data'
            : 'blocked'
      if (badge.textContent) button.append(' ', badge)
      if (i === index) button.setAttribute('aria-current', 'step')
      button.addEventListener('click', () => navigate(i))
      item.append(button)
      return item
    })
  )
  previous.disabled = !player?.getState().canPrevious
  next.disabled = !player?.getState().canNext
  reset.disabled = !player || index === -1
}
function describeStep(step: InvestigationStoryStep) {
  const view = step.view
  const rows: [string, string][] = [
    [
      'Data state',
      story!.dataset.revision === data.revision
        ? story!.dataset.revision
        : `${story!.dataset.revision} (loaded: ${data.revision})`
    ],
    [
      'Camera',
      `centre ${Math.round(view.camera.center.x)}, ${Math.round(view.camera.center.y)}; zoom ${view.camera.zoom.toFixed(2)}`
    ],
    [
      'Filters',
      view.filters.length
        ? view.filters.map((filter) => filter.id).join(', ')
        : 'none'
    ],
    [
      'Selection',
      [...view.interaction.selectedNodeIds, ...view.interaction.selectedEdgeIds]
        .map(String)
        .join(', ') || 'none'
    ],
    [
      'Notes',
      step.annotations.annotations
        .map(
          (note) =>
            `“${note.text}” on ${note.anchor.type === 'world' ? `world ${note.anchor.position.x}, ${note.anchor.position.y}` : `${note.anchor.type} ${note.anchor.id}`}`
        )
        .join('; ') || 'none'
    ]
  ]
  summary.replaceChildren(
    ...rows.flatMap(([term, value]) => {
      const dt = document.createElement('dt'),
        dd = document.createElement('dd')
      dt.textContent = term
      dd.textContent = value
      return [dt, dd]
    })
  )
}
function show(result: StoryNavigation) {
  const step = story!.steps[result.index]!
  const position = `Step ${result.index + 1} of ${story!.steps.length}`
  if (!result.applied) {
    pending = result.reason === 'needs-confirmation' ? result.index : null
    confirmBox.hidden = pending === null
    $('confirm-text').textContent =
      `“${step.title}” was written for other data. Nothing has changed yet.`
    say(
      result.reason === 'blocked'
        ? `${position} cannot be restored. Nothing was changed.`
        : `${position} needs confirmation. Nothing was changed yet.`,
      result.diagnosis.issues
    )
    storyRoot.dataset.lastResult = result.reason
    renderSteps()
    publishState()
    return
  }
  pending = null
  confirmBox.hidden = true
  if (embedded) {
    // The saved cameras belong to the full page. Show the same part in here.
    const camera = engine.getViewport()
    const scale = Math.min(camera.width / 640, camera.height / 460)
    // Leave room for a note at the left edge of a phone.
    const shift = camera.width < 600 && result.index === 0 ? 90 : 0
    const center = { ...camera.center, x: camera.center.x - shift }
    engine.setViewport({ ...camera, center, zoom: camera.zoom * scale })
  }
  storyRoot.dataset.index = String(result.index)
  storyRoot.dataset.lastResult = 'applied'
  stepTitle.textContent = `${result.index + 1}. ${step.title}`
  stepText.textContent = step.text
  describeStep(step)
  say(
    `${position} shown: ${step.title}.${result.diagnosis.issues.length ? ' Missing items were skipped.' : ''}`,
    result.diagnosis.issues
  )
  renderSteps()
  publishState()
}
function navigate(index: number, acceptStale = false) {
  if (!player) return
  try {
    show(player.goTo(index, { acceptStale }))
  } catch (error) {
    say(
      `Step could not be restored: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}
function openStory(input: unknown, origin: string) {
  let parsed: InvestigationStory
  try {
    parsed = parseInvestigationStory(input)
  } catch (error) {
    // Rejected before any restore: the current story, view and notes stay.
    storyRoot.dataset.lastResult = 'rejected'
    say(
      `${origin} was not opened: ${error instanceof Error ? error.message : String(error)}`
    )
    publishState()
    return
  }
  if (player) player.reset()
  story = parsed
  player = createInvestigationStoryPlayer(parsed, {
    engine,
    annotations: notes,
    history,
    diagnosis: datasetOptions
  })
  pending = null
  confirmBox.hidden = true
  storyRoot.dataset.index = '-1'
  storyRoot.dataset.lastResult = 'opened'
  $('story-title').textContent = parsed.title
  $('story-data').textContent =
    `${parsed.steps.length} steps · written for “${parsed.dataset.revision}” · needs ${parsed.requires.filterCodecs.join(', ') || 'no codecs'}`
  stepTitle.textContent = 'Before the first step'
  stepText.textContent =
    'Choose Next or a step to move the camera. The camera only moves when you navigate.'
  summary.replaceChildren()
  const diagnosis = diagnoseInvestigationStory(parsed, engine, datasetOptions())
  const issues = [
    ...diagnosis.storyIssues,
    ...diagnosis.steps.flatMap((step) =>
      step.issues.filter((issue) => issue.scope === 'step')
    )
  ]
  say(
    diagnosis.status === 'ready'
      ? `${origin} opened. All ${parsed.steps.length} steps match the loaded data and codecs.`
      : diagnosis.status === 'stale'
        ? `${origin} opened. Some steps refer to items that are not in the loaded data; they ask before restoring.`
        : `${origin} opened. Some steps cannot be restored with this app; they are marked blocked.`,
    issues
  )
  renderSteps()
  publishState()
}
const sampleText = JSON.stringify(sampleStory)
$('open-sample').addEventListener('click', () =>
  openStory(sampleText, 'Sample story')
)
$('open-newer').addEventListener('click', () =>
  // A newer app changed its filter codec; this page only knows v1.
  openStory(
    sampleText.replaceAll(teamFilterCodecId, 'example.hide-team.v2'),
    'Story from a newer app'
  )
)
$('open-pasted').addEventListener('click', () =>
  openStory($<HTMLTextAreaElement>('paste').value, 'Pasted story')
)
$<HTMLInputElement>('file').addEventListener('change', async (event) => {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (file.size > 4 * 1024 * 1024) {
    say('Story file was not opened: it is larger than 4 MiB.')
    return
  }
  openStory(await file.text(), `Story file ${file.name}`)
})
$('apply-anyway').addEventListener('click', () => {
  if (pending !== null) navigate(pending, true)
})
const goNext = () => {
  const state = player?.getState()
  if (state?.canNext) navigate(state.index + 1)
}
const goPrevious = () => {
  const state = player?.getState()
  if (state?.canPrevious) navigate(state.index - 1)
}
const goReset = () => {
  if (!player || player.getState().index === -1) return
  player.reset()
  pending = null
  confirmBox.hidden = true
  storyRoot.dataset.index = '-1'
  storyRoot.dataset.lastResult = 'reset'
  stepTitle.textContent = 'Back to your own view'
  stepText.textContent =
    'The view and notes from before you opened the story are restored.'
  summary.replaceChildren()
  say('Reset: your own view and notes are back.')
  renderSteps()
  publishState()
}
next.addEventListener('click', goNext)
previous.addEventListener('click', goPrevious)
reset.addEventListener('click', goReset)
for (const region of [stepList, document.querySelector('.navigation')!])
  region.addEventListener('keydown', (event) => {
    const key = (event as KeyboardEvent).key
    if (key === 'ArrowRight') goNext()
    else if (key === 'ArrowLeft') goPrevious()
    else if (key === 'Home') goReset()
    else return
    event.preventDefault()
    // Keep focus on the current step so repeated keys keep working.
    if (region === stepList)
      stepList
        .querySelector<HTMLButtonElement>('[aria-current="step"]')
        ?.focus()
  })

function loadData(graph: typeof investigationGraph, revision: string) {
  data = { revision, graph }
  // Filters are app state; drop any whose items vanished with the data.
  const filters: GraphViewFilter<N, E>[] = [
    ...engine.getViewConfiguration().filters
  ]
  engine.loadGraph(graph)
  engine.setViewFilters(filters)
  renderSteps()
  if (story) {
    const diagnosis = diagnoseInvestigationStory(
      story,
      engine,
      datasetOptions()
    )
    say(
      diagnosis.status === 'ready'
        ? `Loaded “${revision}”. The story matches this data.`
        : `Loaded “${revision}”. The story is checked again before each step.`,
      diagnosis.storyIssues
    )
  }
  publishState()
}
$('load-newer-data').addEventListener('click', () =>
  loadData(retiredLedgerGraph, retiredLedgerRevision)
)
$('load-original-data').addEventListener('click', () =>
  loadData(investigationGraph, originalRevision)
)

// Authoring: capture the current view plus one note per step, then export.
const authored: InvestigationStoryStep[] = []
const authorStatus = $('author-status')
$('add-step').addEventListener('click', () => {
  try {
    const title = $<HTMLInputElement>('author-title-input').value.trim()
    if (!title) throw new Error('Give the step a title.')
    const noteText = $<HTMLInputElement>('author-note').value.trim()
    const anchorKind = $<HTMLSelectElement>('author-anchor').value
    const interaction = engine.getInteractionState()
    let note: GraphAnnotation | null = null
    if (anchorKind !== 'none' && noteText) {
      const node = interaction.focusedNodeId ?? interaction.selectedNodeIds[0],
        edge = interaction.focusedEdgeId ?? interaction.selectedEdgeIds[0]
      const id = `note-${authored.length + 1}`
      if (anchorKind === 'world')
        note = {
          id,
          text: noteText,
          anchor: { type: 'world', position: engine.getViewport().center }
        }
      else if (node !== undefined && node !== null)
        note = {
          id,
          text: noteText,
          anchor: { type: 'node', id: node },
          screenOffset: { x: 0, y: -44 }
        }
      else if (edge !== undefined && edge !== null)
        note = { id, text: noteText, anchor: { type: 'edge', id: edge } }
      else
        throw new Error(
          'Select a service or connection first, or anchor the note to the camera centre.'
        )
    }
    notes.replace(note ? [note] : [])
    authored.push(
      captureStoryStep(
        { engine, annotations: notes, savedView },
        {
          id: `step-${authored.length + 1}`,
          title,
          text: $<HTMLTextAreaElement>('author-text').value
        }
      )
    )
    authorStatus.textContent = `${authored.length} step${authored.length === 1 ? '' : 's'} captured. Graph data is unchanged.`
  } catch (error) {
    authorStatus.textContent =
      error instanceof Error ? error.message : String(error)
  }
  publishState()
})
let downloadUrl: string | null = null
$('export').addEventListener('click', () => {
  if (!authored.length) {
    authorStatus.textContent = 'Add at least one step before exporting.'
    return
  }
  const json = serializeInvestigationStory(
    createInvestigationStory(engine, {
      title: 'My investigation',
      dataset: { id: storyDatasetId, revision: data.revision },
      steps: authored
    })
  )
  $<HTMLTextAreaElement>('paste').value = json
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = URL.createObjectURL(
    new Blob([json], { type: 'application/json' })
  )
  const link = $<HTMLAnchorElement>('download')
  link.href = downloadUrl
  link.hidden = false
  authorStatus.textContent = `Exported ${authored.length} steps as local JSON (${json.length} characters). It stays on this device; nothing is uploaded or put into the URL.`
})

renderSteps()
publishState()
if (embedded) {
  // In the Storybook frame the story is already open at its first step.
  openStory(sampleText, 'Sample story')
  navigate(0)
}
surface.dataset.ready = 'true'
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  noteLayer.dispose()
  stateLayer.dispose()
  detachInput()
  engine.destroy()
})
