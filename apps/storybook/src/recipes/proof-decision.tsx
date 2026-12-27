import { useEffect, useRef, useState } from 'react'
import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const outcomes = {
  no: { id: 'gate-revise', label: 'No', target: 'Revise draft' },
  yes: { id: 'gate-proof', label: 'Yes', target: 'Send to proof' }
} as const

const graph = {
  nodes: [
    { id: 'draft', label: 'Draft', position: { x: -154, y: 0 } },
    { id: 'gate', label: 'Complete?', position: { x: -30, y: 0 } },
    {
      id: 'proof',
      label: outcomes.yes.target,
      position: { x: 144, y: -140 }
    },
    {
      id: 'revise',
      label: outcomes.no.target,
      position: { x: 144, y: 140 }
    }
  ],
  edges: [
    { id: 'draft-gate', source: 'draft', target: 'gate', directed: true },
    {
      id: outcomes.yes.id,
      label: outcomes.yes.label,
      source: 'gate',
      target: 'proof',
      directed: true
    },
    {
      id: outcomes.no.id,
      label: outcomes.no.label,
      source: 'gate',
      target: 'revise',
      directed: true
    }
  ]
} satisfies RawGraph

function mountDecision(surface: HTMLElement) {
  const renderer = new CanvasGraphRenderer({ labels: { mode: 'all' } })
  const engine = createGraphEngine({
    graph,
    renderer,
    displayDetail: { mode: 'off' },
    theme: {
      backgroundColor: '#f7fafb',
      node: { shape: 'rounded-rect', radius: 16, fill: '#d5e8ed' },
      edge: { stroke: '#647887', strokeWidth: 2 },
      label: { fontSize: 13, fill: '#193548' }
    }
  })
  const fit = () => engine.fitToView({ extent: 'rendered', padding: 22 })

  function showBranch(outcome: keyof typeof outcomes) {
    engine.setStyleRules({
      nodes: [
        {
          id: 'decision-symbol',
          when: ({ id }) => id === 'gate',
          appearance: { node: { shape: 'diamond', fill: '#f1d485' } }
        }
      ],
      edges: [
        {
          id: 'active-outcome',
          when: ({ id }) => id === outcomes[outcome].id,
          appearance: {
            edge: { stroke: '#195a89', strokeWidth: 5, arrow: { size: 8 } },
            label: { fontWeight: '700' }
          }
        }
      ]
    })
  }

  showBranch('no')
  engine.mount(surface)
  fit()
  const stop = engine.onLifecycle('render:after', ({ reasons }) => {
    if (reasons.includes('resize')) fit()
  })
  return {
    showBranch,
    download() {
      engine.render()
      const svg = renderer.exportSvg({
        scope: 'graph',
        scale: 1,
        padding: 20,
        layers: 'none',
        unsupportedVisuals: 'error'
      })
      const link = surface.ownerDocument.createElement('a')
      link.href = svg.dataUrl
      link.download = 'proof-decision.svg'
      link.click()
    },
    destroy() {
      stop()
      engine.destroy()
    }
  }
}

/** One host-owned checklist decision, projected onto a fixed graph. */
export function ProofDecision() {
  const surface = useRef<HTMLDivElement>(null)
  const mounted = useRef<ReturnType<typeof mountDecision>>()
  const [complete, setComplete] = useState(false)
  const outcome = outcomes[complete ? 'yes' : 'no']

  useEffect(() => {
    if (!surface.current) return
    const view = mountDecision(surface.current)
    mounted.current = view
    return () => {
      mounted.current = undefined
      view.destroy()
    }
  }, [])

  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={complete}
          onChange={(event) => {
            const checked = event.currentTarget.checked
            mounted.current?.showBranch(checked ? 'yes' : 'no')
            setComplete(checked)
          }}
        />{' '}
        Checklist complete
      </label>
      <p role="status" aria-label="Next step">
        {outcome.label} · {outcome.target}
      </p>
      <div
        ref={surface}
        role="img"
        aria-label="Draft leads to the checklist decision. Yes leads to Send to proof. No leads to Revise draft."
        style={{ width: '100%', height: 248, overflow: 'hidden' }}
      />
      <button type="button" onClick={() => mounted.current?.download()}>
        Download SVG
      </button>
    </>
  )
}
