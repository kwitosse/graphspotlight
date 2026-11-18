import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'
import { runSupportReproduction } from '../../../../scripts/support-reproduction/fixture.js'
import { createInspectorFixture } from './fixture.js'
import { exportInspector } from './inspector.js'
import './style.css'
const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T
const graph = $('graph')
const fixture = createInspectorFixture({
  renderer: new CanvasGraphRenderer(),
  viewport: createViewport({ width: graph.clientWidth, height: 360 })
})
const { engine, inspector } = fixture
engine.mount(graph)
let pendingJob: ReturnType<typeof fixture.pending> | null = null
let active = true,
  preview: string | null = null
function summarizeReproduction(
  packet: Awaited<ReturnType<typeof runSupportReproduction>>
) {
  return {
    schema: 'graphora-support-reproduction/v1',
    scope: 'separate-known-synthetic-reproduction',
    scenarios: packet.scenarios.map((row) => ({
      status: row.terminal.status,
      reason: row.terminal.reason,
      sourceVersion: row.terminal.sourceVersion,
      settled: row.settled
    })),
    phases: {
      style: packet.phases.style,
      asset: packet.phases.asset,
      layout: packet.phases.layout
    }
  }
}
let reproduction: ReturnType<typeof summarizeReproduction> | null = null
function invalidatePreview() {
  preview = null
  ;($('download') as HTMLButtonElement).disabled = true
  $('packet').textContent = 'Choose Preview local JSON.'
}
function render() {
  if (!active) return
  const value = inspector.read(),
    packet = exportInspector(inspector)
  $('summary').textContent =
    `Scalars ${packet.scalarFreshness}; recording ${value.enabled ? 'enabled' : 'disabled'}; inspector ${value.disposed ? 'disposed' : 'active'}; generation ${value.generation}; evicted ${value.evicted}. Source ${packet.source?.nodes ?? 'unavailable'} nodes / ${packet.source?.edges ?? 'unavailable'} edges, version ${packet.source?.version ?? 'unavailable'}. View ${packet.view?.status ?? 'unavailable'}: ${packet.view?.nodes ?? 'unavailable'} nodes / ${packet.view?.edges ?? 'unavailable'} edges, version ${packet.view?.version ?? 'unavailable'}. Engine ${packet.runtime?.destroyed ? 'destroyed' : 'live'}, mounted ${packet.runtime?.mounted ?? false}.`
  $('filter-proof').textContent =
    `${value.filter.validity}. Last attempt: ${value.filter.attempt}. ${value.filter.evidence ? `Own fixture filter returned ${value.filter.evidence.decision} for the missing service. At commit: present in source, absent in view; incident edge excluded through its endpoint. Source v${value.filter.evidence.sourceVersion}, view v${value.filter.evidence.viewVersion}, configuration ${value.filter.evidence.configuration}, generation ${value.filter.evidence.generation}.` : 'Repeat Apply filter while recording. Unknown causes: unavailable.'}`
  $('fill-proof').textContent =
    `${value.fill.validity}. Last attempt: ${value.fill.attempt}. ${value.fill.evidence ? `node.fill: ${value.fill.evidence.contributions.join(' → ')}. Last actual contributor: ${value.fill.evidence.contributions.at(-1) ?? 'unavailable'} (rule basis only). Plain service: no contribution. Source v${value.fill.evidence.sourceVersion}, view v${value.fill.evidence.viewVersion}, configuration ${value.fill.evidence.configuration}, generation ${value.fill.evidence.generation}.` : 'Repeat Apply competing fills while recording.'}`
  $('layouts').replaceChildren(
    ...value.terminals.map((row) => {
      const item = document.createElement('li')
      item.textContent = `Run ${row.run}: ${row.status}; reason ${row.reason}; correlated ${row.correlated}; source v${row.source}; generation ${row.generation}.`
      return item
    })
  )
  $('scalars').textContent = JSON.stringify(packet, null, 2)
  ;($('actions') as HTMLFieldSetElement).disabled =
    packet.runtime?.destroyed === true
  ;($('enable') as HTMLButtonElement).disabled =
    value.disposed || packet.runtime?.destroyed === true
  invalidatePreview()
}
function action(id: string, run: () => unknown | Promise<unknown>) {
  $(id).addEventListener('click', () => {
    void (async () => {
      try {
        await run()
        if (active)
          $('notice').textContent =
            `${$(id).textContent}: finished; inspect the last attempt below.`
      } catch {
        if (active)
          $('notice').textContent =
            `${$(id).textContent}: failed; no candidate evidence committed.`
      } finally {
        render()
      }
    })()
  })
}
action('enable', () => inspector.enable())
action('disable', () => inspector.disable())
action('read', () => undefined)
action('reset', () => inspector.reset())
action('dispose', () => inspector.dispose())
action('filter', () => fixture.filter())
action('fill', () => fixture.fill())
action('filter-fail', () => fixture.filter(true))
action('fill-fail', () => fixture.fill(true))
action('stale', () => fixture.staleView())
action('recover', () => fixture.recover())
action('destroy', () => engine.destroy())
action('pending', () => {
  if (pendingJob) pendingJob.handle.cancel()
  pendingJob = fixture.pending()
})
action('complete-pending', async () => {
  if (pendingJob) {
    pendingJob.resolve()
    await pendingJob.settled
    pendingJob = null
  }
})
action('cancel-pending', async () => {
  if (pendingJob) {
    pendingJob.handle.cancel()
    await pendingJob.settled
    pendingJob.resolve()
    pendingJob = null
  }
})
action('layout', () =>
  fixture.layout(
    ($('scenario') as HTMLSelectElement).value as Parameters<
      typeof fixture.layout
    >[0]
  )
)
$('preview').addEventListener('click', () => {
  preview = JSON.stringify(
    {
      inspector: exportInspector(inspector),
      separateReproduction: reproduction
    },
    null,
    2
  )
  $('packet').textContent = preview
  ;($('download') as HTMLButtonElement).disabled = false
})
$('download').addEventListener('click', () => {
  if (!preview) return
  const url = URL.createObjectURL(
    new Blob([preview], { type: 'application/json' })
  )
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'graphora-integration-inspector.json'
  anchor.click()
  URL.revokeObjectURL(url)
})
$('repro').addEventListener('click', () => {
  ;($('repro') as HTMLButtonElement).disabled = true
  $('repro-status').textContent = 'Separate reproduction: pending.'
  invalidatePreview()
  void runSupportReproduction({ runtime: 'browser', record: false })
    .then(
      (packet) => {
        if (active) {
          reproduction = summarizeReproduction(packet)
          invalidatePreview()
          $('repro-status').textContent =
            'Separate reproduction: completed; five correlated scenarios.'
        }
      },
      () => {
        if (active) {
          reproduction = null
          $('repro-status').textContent =
            'Separate reproduction: failed or incomplete.'
        }
      }
    )
    .finally(() => {
      if (active) ($('repro') as HTMLButtonElement).disabled = false
    })
})
const resize = new ResizeObserver(() => {
  if (active && !engine.getDiagnostics().runtime.destroyed)
    engine.resize({ width: graph.clientWidth, height: 360 })
})
resize.observe(graph)
window.addEventListener(
  'pagehide',
  () => {
    active = false
    resize.disconnect()
    inspector.dispose()
    engine.destroy()
  },
  { once: true }
)
render()
