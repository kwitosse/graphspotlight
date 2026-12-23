import { useEffect, useRef, useState } from 'react'
import type { InvestigationScope } from '@graphspotlight/analytics'
import { Chrome, Source } from './Chrome'
import {
  mountMandatoryIntermediates,
  stations,
  type MandatoryIntermediatesDemo
} from './recipes/mandatory-intermediates'
import source from './recipes/mandatory-intermediates?raw'

export default {
  title: 'Analysis/Paths and routes',
  id: 'mandatory-intermediates',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const FindSharedTransfer = {
  name: 'Find nodes that every route needs',
  render: function FindSharedTransfer() {
    const host = useRef<HTMLDivElement>(null)
    const recipe = useRef<ReturnType<typeof mountMandatoryIntermediates>>()
    const [state, setState] = useState<MandatoryIntermediatesDemo>()
    useEffect(() => {
      if (!host.current) return
      const mounted = mountMandatoryIntermediates(host.current, setState)
      recipe.current = mounted
      return () => {
        recipe.current = undefined
        mounted.destroy()
      }
    }, [])

    return (
      <Chrome>
        <h1>Find nodes that every route needs</h1>
        <p>
          The thick outline marks a node that every route passes through. Add a
          bypass from Branch B to Target to see whether the transfer hub is
          still needed.
        </p>
        <div className="catalog-controls">
          <label>
            Start{' '}
            <select
              value={state?.from ?? 'S'}
              onChange={(event) =>
                recipe.current?.setStart(event.currentTarget.value)
              }
            >
              {stations.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Target{' '}
            <select
              value={state?.to ?? 'T'}
              onChange={(event) =>
                recipe.current?.setTarget(event.currentTarget.value)
              }
            >
              {stations.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Analyze{' '}
            <select
              value={state?.scope ?? 'visible'}
              onChange={(event) =>
                recipe.current?.setScope(
                  event.currentTarget.value as InvestigationScope
                )
              }
            >
              <option value="visible">Visible graph</option>
              <option value="source">Source graph</option>
            </select>
          </label>
          <button
            type="button"
            disabled={!state || state.bypass}
            onClick={() => recipe.current?.addBypass()}
          >
            Add bypass
          </button>
          <label>
            <input
              type="checkbox"
              checked={state?.gateHidden ?? false}
              onChange={(event) =>
                recipe.current?.hideGate(event.currentTarget.checked)
              }
            />{' '}
            Hide transfer hub
          </label>
          <button type="button" onClick={() => recipe.current?.run()}>
            Run analysis
          </button>
          <button type="button" onClick={() => recipe.current?.reset()}>
            Reset
          </button>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          style={{ height: 300 }}
          role="region"
          aria-label="Directed transfer graph"
        />
        <p role="status" aria-label="Mandatory intermediates result">
          {state?.message}
        </p>
        <ul aria-label="Mandatory intermediate nodes">
          {state?.rows.map(({ id, label, visible }) => (
            <li key={id}>
              {label}
              {visible ? '' : ' (hidden in the current view)'}
            </li>
          ))}
        </ul>
        <details>
          <summary>Inspect graph state</summary>
          <pre aria-label="Graph state">
            {JSON.stringify(state?.evidence, null, 2)}
          </pre>
        </details>
        <Source source={source} />
      </Chrome>
    )
  }
}
