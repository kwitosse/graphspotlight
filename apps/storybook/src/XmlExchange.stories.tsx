import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  graphMlCompoundSample,
  graphMlMissingPortSample,
  graphMlSample,
  inspectGraphMl
} from './recipes/graphml-exchange'
import {
  gexfSample,
  gexfVisualSample,
  inspectGexf
} from './recipes/gexf-exchange'
import graphMlSource from './recipes/graphml-exchange?raw'
import gexfSource from './recipes/gexf-exchange?raw'

export default {
  title: 'Editing, import and export/GraphML and GEXF',
  id: 'xml-exchange',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const display = {
  graphml: {
    sample: graphMlSample,
    run: inspectGraphMl,
    source: graphMlSource,
    title: 'Import and re-export GraphML',
    guide: '../docs/guides/graphml-exchange.html',
    limit:
      'Edit the GraphML, import it and compare the exported file. Groups are not supported here, and very large numbers are kept as text.'
  },
  'graphml-compounds': {
    sample: graphMlCompoundSample,
    run: inspectGraphMl,
    source: graphMlSource,
    title: 'See which GraphML files are rejected',
    guide: '../docs/guides/graphml-exchange.html#groups-and-ports',
    limit:
      'This file contains nested groups and a connection between ports. GraphSpotlight rejects the whole file instead of dropping parts of it.'
  },
  gexf: {
    sample: gexfSample,
    run: inspectGexf,
    source: gexfSource,
    title: 'Import and re-export GEXF',
    guide: '../docs/guides/gexf-exchange.html',
    limit:
      'Edit the GEXF, import it and compare the exported file. Edge types and weights are kept.'
  },
  'gexf-visuals': {
    sample: gexfVisualSample,
    run: inspectGexf,
    source: gexfSource,
    title: 'Import positions and colors from Gephi',
    guide: '../docs/guides/gexf-exchange.html#files-from-gephi-and-networkx',
    limit:
      'This file has the structure of a Gephi export. Positions, sizes and colors arrive in the graph. Every part without a place in it is listed under issues.'
  }
}

function ExchangeStory({ format }: { format: keyof typeof display }) {
  const spec = display[format]
  const [input, setInput] = useState(spec.sample)
  const [restricted, setRestricted] = useState(false)
  const [output, setOutput] = useState<ReturnType<typeof spec.run>>()
  function reset() {
    setInput(spec.sample)
    setRestricted(false)
    setOutput(undefined)
  }
  return (
    <Chrome>
      <h1>{spec.title}</h1>
      <p>{spec.limit}</p>
      <label>
        Source XML
        <textarea
          rows={12}
          spellCheck={false}
          value={input}
          onChange={(event) => {
            setInput(event.target.value)
            setOutput(undefined)
          }}
        />
      </label>
      <div className="catalog-controls">
        <label>
          <input
            type="checkbox"
            checked={restricted}
            onChange={(event) => {
              setRestricted(event.target.checked)
              setOutput(undefined)
            }}
          />{' '}
          Limit to one node
        </label>
        <button
          data-primary
          type="button"
          onClick={() => setOutput(spec.run(input, restricted ? 1 : undefined))}
        >
          Inspect roundtrip
        </button>
        {format === 'graphml-compounds' && (
          <button
            type="button"
            onClick={() => {
              setInput(graphMlMissingPortSample)
              setOutput(undefined)
            }}
          >
            Load missing-port sample
          </button>
        )}
        <button type="button" onClick={reset}>
          Reset
        </button>
        <a href={spec.guide} target="_top">
          Format contract
        </a>
      </div>
      {output && (
        <pre className="result" role="status" tabIndex={0}>
          {typeof output.status === 'string'
            ? output.status
            : JSON.stringify(output.status, null, 2)}
        </pre>
      )}
      {output?.document && (
        <details open>
          <summary>Parsed fields and report</summary>
          <pre tabIndex={0}>{JSON.stringify(output.document, null, 2)}</pre>
        </details>
      )}
      {output?.xml && (
        <details>
          <summary>Canonical XML</summary>
          <pre tabIndex={0}>{output.xml}</pre>
        </details>
      )}
      {output?.roundtrip && (
        <details>
          <summary>Document read from the canonical XML</summary>
          <pre tabIndex={0}>{JSON.stringify(output.roundtrip, null, 2)}</pre>
        </details>
      )}
      <Source source={spec.source} />
    </Chrome>
  )
}

export const Graphml = {
  name: 'Import and re-export GraphML',
  render: () => <ExchangeStory key="graphml" format="graphml" />
}
export const GraphmlCompounds = {
  name: 'See which GraphML files are rejected',
  render: () => (
    <ExchangeStory key="graphml-compounds" format="graphml-compounds" />
  )
}
export const Gexf = {
  name: 'Import and re-export GEXF',
  render: () => <ExchangeStory key="gexf" format="gexf" />
}
export const GexfVisuals = {
  name: 'Import positions and colors from Gephi',
  render: () => <ExchangeStory key="gexf-visuals" format="gexf-visuals" />
}
