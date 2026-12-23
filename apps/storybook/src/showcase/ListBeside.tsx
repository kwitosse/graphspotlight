import { useMemo, useState } from 'react'
import { Graph, GraphCompanion, type GraphRef } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

/** Language, tone, x, y, the branch it belongs to and where it is spoken. */
const languages: [string, Tone, number, number, string, string][] = [
  ['Indo-European', 'gray', 0, 0, '', ''],
  ['Romance', 'amber', -170, -70, 'Indo-European', ''],
  ['Germanic', 'blue', 170, -70, 'Indo-European', ''],
  ['Slavic', 'violet', 150, 90, 'Indo-European', ''],
  ['Indo-Iranian', 'teal', -140, 100, 'Indo-European', ''],
  ['Spanish', 'amber', -300, -150, 'Romance', 'Spain, Mexico, Argentina'],
  ['Portuguese', 'amber', -190, -190, 'Romance', 'Portugal, Brazil, Angola'],
  ['French', 'amber', -330, -50, 'Romance', 'France, Canada, Senegal'],
  ['English', 'blue', 80, -180, 'Germanic', 'United Kingdom, India, Kenya'],
  ['German', 'blue', 200, -190, 'Germanic', 'Germany, Austria, Switzerland'],
  ['Swedish', 'blue', 310, -130, 'Germanic', 'Sweden, Finland'],
  ['Dutch', 'blue', 330, -30, 'Germanic', 'Netherlands, Belgium, Suriname'],
  ['Polish', 'violet', 290, 80, 'Slavic', 'Poland'],
  ['Czech', 'violet', 240, 180, 'Slavic', 'Czechia'],
  ['Bulgarian', 'violet', 120, 200, 'Slavic', 'Bulgaria'],
  ['Hindi', 'teal', -40, 200, 'Indo-Iranian', 'India, Fiji'],
  ['Persian', 'teal', -170, 210, 'Indo-Iranian', 'Iran, Afghanistan'],
  ['Urdu', 'teal', -290, 140, 'Indo-Iranian', 'Pakistan, India']
]
/** Use the height of a phone and the width of a desktop. */
const [wide, tall] = innerWidth < 600 ? [0.6, 1.2] : [1, 1]
const graph = {
  nodes: languages.map(([id, tone, x, y, , countries]) => ({
    id,
    label: id,
    position: { x: x * wide, y: y * tall },
    data: { countries },
    attributes: { tone }
  })),
  edges: languages.slice(1).map(([target, , , , source]) => ({
    id: source + ' to ' + target,
    source,
    target,
    directed: false
  }))
}

export function ListBeside() {
  const look = useLook()
  const [view, setView] = useState<GraphRef<{ countries: string }> | null>(null)
  const styleRules = useMemo(
    () => ({
      nodes: Object.entries(look.tones).map(([tone, node]) => ({
        id: tone,
        when: ({ attributes }: { attributes: { tone?: unknown } }) =>
          attributes.tone === tone,
        appearance: { node }
      }))
    }),
    [look]
  )

  return (
    <div className="split">
      <Graph
        className="surface"
        ariaLabel="Family tree of languages"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        defaultSelection={{ selectedNodeIds: ['Portuguese'] }}
        onReady={setView}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
      <aside className="language-list">
        <style>{css}</style>
        <GraphCompanion
          view={view}
          label="Languages"
          searchLabel="Language or country"
          selectionMode="single"
          edges={false}
        />
      </aside>
    </div>
  )
}

/** The list comes without styles, so that it can look like your app. */
const css = `
.language-list { max-height: clamp(20rem, 58vh, 36rem); overflow: auto; box-sizing: border-box; }
.language-list input[type='search'] { width: 100% !important; margin: 0.4rem 0 0.75rem !important; }
.language-list ul { margin: 0; padding: 0; list-style: none; }
.language-list li label { padding: 0.35rem 0.5rem; border-radius: 8px; font-weight: 450 !important; cursor: pointer; }
.language-list li label:has(:checked) { background: var(--product-active); font-weight: 650 !important; }
.language-list :is(h2, [role='status'], [role='group']) { position: absolute; clip-path: inset(50%); }
`
