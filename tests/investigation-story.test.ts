import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  createGraphEngine,
  createSavedViewHistory
} from '@graphspotlight/engine'
import {
  createGraphAnnotations,
  createViewport
} from '@graphspotlight/renderer'
import { investigationGraph } from '../examples/shared/investigation-data.js'
import {
  authorSampleStory,
  originalRevision,
  retiredLedgerGraph,
  retiredLedgerRevision,
  storyDatasetId,
  storySavedViewOptions
} from '../examples/shared/investigation-story-fixture.js'
import {
  createInvestigationStoryPlayer,
  diagnoseInvestigationStory,
  InvestigationStoryFormatError,
  parseInvestigationStory,
  serializeInvestigationStory,
  storyDatasetFingerprint
} from '../examples/shared/investigation-story.js'

const samplePath = fileURLToPath(
  new URL('../examples/shared/investigation-story.sample.json', import.meta.url)
)
const create = (graph = investigationGraph) =>
  createGraphEngine({
    graph,
    viewport: createViewport({ width: 800, height: 420 })
  })
const authored = () => {
  const engine = create(),
    notes = createGraphAnnotations()
  const story = authorSampleStory(engine, notes)
  engine.destroy()
  return story
}
const sample = () => parseInvestigationStory(readFileSync(samplePath, 'utf8'))
const diagnosisOptions = (revision = originalRevision) => ({
  dataset: { id: storyDatasetId, revision },
  savedView: storySavedViewOptions()
})
const reader = (graph = investigationGraph) => {
  const engine = create(graph),
    notes = createGraphAnnotations()
  const savedView = storySavedViewOptions()
  const history = createSavedViewHistory(engine, savedView)
  return { engine, notes, history }
}

describe('investigation story recipe (EXP-05)', () => {
  it('ships a sample JSON that is exactly what the authoring recipe produces', () => {
    const json = serializeInvestigationStory(authored())
    if (process.env.UPDATE_STORY_SAMPLE) writeFileSync(samplePath, json)
    // Prettier owns the committed file's whitespace; the content must match.
    expect(JSON.parse(readFileSync(samplePath, 'utf8'))).toEqual(
      JSON.parse(json)
    )
    const story = sample()
    expect(story.steps.map((step) => step.id)).toEqual([
      'overview',
      'parallel-routes',
      'payment-cycle',
      'without-commerce'
    ])
    expect(story.requires.filterCodecs).toEqual(['example.hide-team.v1'])
  })

  it('stores IDs, geometry and notes but no labels or business attributes', () => {
    const json = readFileSync(samplePath, 'utf8')
    for (const label of [
      'Disconnected sandbox',
      '"cost"',
      '"label"',
      '"data"',
      '"attributes"'
    ])
      expect(json).not.toContain(label)
    expect(sample().dataset.fingerprint).toBe(
      storyDatasetFingerprint(create().snapshot())
    )
  })

  it('rejects unknown versions, unknown fields and lying requirement headers before restore', () => {
    const raw = JSON.parse(readFileSync(samplePath, 'utf8')) as Record<
      string,
      unknown
    >
    expect(() => parseInvestigationStory({ ...raw, version: 2 })).toThrow(
      /version 2 \(this app reads version 1\)/
    )
    expect(() => parseInvestigationStory({ ...raw, extra: true })).toThrow(
      InvestigationStoryFormatError
    )
    expect(() =>
      parseInvestigationStory({
        ...raw,
        requires: { ...(raw.requires as object), filterCodecs: [] }
      })
    ).toThrow(/requires.filterCodecs/)
    expect(() => parseInvestigationStory({ ...raw, steps: [] })).toThrow(
      /at least one step/
    )
    expect(() =>
      parseInvestigationStory(JSON.stringify(raw), { maxDocumentLength: 100 })
    ).toThrow(/pre-parse limit/)
    expect(() => parseInvestigationStory('{nope')).toThrow(/not JSON/)
  })

  it('diagnoses compatible data as ready for every step', () => {
    const { engine } = reader()
    const diagnosis = diagnoseInvestigationStory(
      sample(),
      engine,
      diagnosisOptions()
    )
    expect(diagnosis.status).toBe('ready')
    expect(diagnosis.steps.every((step) => step.status === 'ready')).toBe(true)
  })

  it('explains changed data per step as stale with the missing IDs', () => {
    const { engine } = reader(retiredLedgerGraph)
    const diagnosis = diagnoseInvestigationStory(
      sample(),
      engine,
      diagnosisOptions(retiredLedgerRevision)
    )
    expect(diagnosis.status).toBe('stale')
    expect(diagnosis.storyIssues.map((issue) => issue.code)).toEqual([
      'dataset-changed'
    ])
    const cycle = diagnosis.steps.find(
      (step) => step.stepId === 'payment-cycle'
    )!
    expect(cycle.status).toBe('stale')
    expect(
      Object.fromEntries(cycle.issues.map((issue) => [issue.code, issue.ids]))
    ).toEqual({
      'dataset-changed': undefined,
      'missing-nodes': ['ledger'],
      'missing-edges': ['ledger-orders'],
      'missing-annotation-anchors': ['cycle']
    })
  })

  it('blocks unknown codecs and foreign datasets without mutating anything', () => {
    const raw = JSON.parse(readFileSync(samplePath, 'utf8'))
    const newer = parseInvestigationStory(
      JSON.parse(
        JSON.stringify(raw).replaceAll(
          'example.hide-team.v1',
          'example.hide-team.v2'
        )
      )
    )
    const { engine, notes, history } = reader()
    const diagnosis = diagnoseInvestigationStory(
      newer,
      engine,
      diagnosisOptions()
    )
    expect(diagnosis.steps.map((step) => step.status)).toEqual([
      'ready',
      'ready',
      'ready',
      'blocked'
    ])
    expect(diagnosis.steps[3]!.issues[0]!.code).toBe('unknown-filter-codec')
    const foreign = diagnoseInvestigationStory(sample(), engine, {
      ...diagnosisOptions(),
      dataset: { id: 'example.other', revision: 'x' }
    })
    expect(foreign.status).toBe('blocked')

    const player = createInvestigationStoryPlayer(newer, {
      engine,
      annotations: notes,
      history,
      diagnosis: diagnosisOptions()
    })
    const before = {
      version: engine.snapshot().version,
      view: engine.getViewState(),
      camera: engine.getViewport(),
      notes: notes.getState().revision,
      history: history.getState().entries.length
    }
    const result = player.goTo(3, { acceptStale: true })
    expect(result).toMatchObject({ applied: false, reason: 'blocked' })
    expect({
      version: engine.snapshot().version,
      view: engine.getViewState(),
      camera: engine.getViewport(),
      notes: notes.getState().revision,
      history: history.getState().entries.length
    }).toEqual(before)
  })

  it('asks before applying a stale step, then skips the missing items', () => {
    const { engine, notes, history } = reader(retiredLedgerGraph)
    const player = createInvestigationStoryPlayer(sample(), {
      engine,
      annotations: notes,
      history,
      diagnosis: diagnosisOptions(retiredLedgerRevision)
    })
    const camera = engine.getViewport()
    expect(player.goTo(2)).toMatchObject({
      applied: false,
      reason: 'needs-confirmation'
    })
    expect(engine.getViewport()).toBe(camera)
    const applied = player.goTo(2, { acceptStale: true })
    expect(applied.applied).toBe(true)
    if (!applied.applied) return
    expect(applied.result.missingNodeIds).toContain('ledger')
    expect(engine.getInteractionState().selectedNodeIds).toEqual([
      'orders',
      'payments'
    ])
    expect(notes.getState().annotations.map((note) => note.id)).toEqual([
      'cycle',
      'cycle-area'
    ])
  })

  it('navigates forward, back and reset through SavedViewHistory without undoing data', () => {
    const { engine, notes, history } = reader()
    notes.replace([
      { id: 'mine', text: 'Reader note', anchor: { type: 'node', id: 'web' } }
    ])
    const startCamera = engine.getViewport()
    const player = createInvestigationStoryPlayer(sample(), {
      engine,
      annotations: notes,
      history,
      diagnosis: diagnosisOptions()
    })
    expect(player.getState()).toMatchObject({ index: -1, canNext: true })
    player.next()
    player.next()
    expect(player.getState()).toMatchObject({ index: 1, canPrevious: true })
    expect(engine.getInteractionState().focusedEdgeId).toBe(
      'gateway-orders-slow'
    )
    // A data edit made while reading stays when navigating: not a data undo.
    const web = engine.snapshot().nodes.find((node) => node.key === 'web')!
    engine.store.updateNodeAttributes(web.id, { reviewed: true })
    player.goTo(3)
    expect(engine.getViewConfiguration().filters.map((f) => f.id)).toEqual([
      'hide-team:Commerce'
    ])
    expect(
      engine.viewSnapshot().nodes.some((node) => node.key === 'orders')
    ).toBe(false)
    player.previous()
    expect(engine.getViewConfiguration().filters).toEqual([])
    expect(
      engine.snapshot().nodes.find((node) => node.key === 'web')!.attributes
    ).toEqual({ reviewed: true })
    // Applied steps are ordinary history entries; the existing engine navigates them.
    expect(history.getState().entries.length).toBe(4)
    history.back()
    expect(engine.getViewConfiguration().filters.map((f) => f.id)).toEqual([
      'hide-team:Commerce'
    ])
    player.reset()
    expect(player.getState().index).toBe(-1)
    expect(engine.getViewport().zoom).toBe(startCamera.zoom)
    expect(engine.getViewport().center).toEqual(startCamera.center)
    expect(notes.getState().annotations.map((note) => note.id)).toEqual([
      'mine'
    ])
  })
})
