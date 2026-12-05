import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  graphMlCompoundSample,
  graphMlMissingPortSample,
  graphMlSample,
  inspectGraphMl
} from './recipes/graphml-exchange'
import { gexfSample, inspectGexf } from './recipes/gexf-exchange'
import graphMlSource from './recipes/graphml-exchange?raw'
import gexfSource from './recipes/gexf-exchange?raw'

export default {
  title: 'Import, export and integrate/Import data',
  id: 'xml-exchange'
}

const display = {
  graphml: {
    sample: graphMlSample,
    run: inspectGraphMl,
    source: graphMlSource,
    title: 'Roundtrip typed GraphML data',
    guide: '../docs/guides/graphml-exchange.html',
    limit:
      'GraphML supports one flat graph. Exact long values use decimal strings.'
  },
  'graphml-compounds': {
    sample: graphMlCompoundSample,
    run: inspectGraphMl,
    source: graphMlSource,
    title: 'Inspect GraphML groups and ports',
    guide: '../docs/guides/graphml-exchange.html#groups-and-ports',
    limit:
      'This sample has two nested group IDs and a directed edge between named ports. The flat subset rejects the entire document.'
  },
  gexf: {
    sample: gexfSample,
    run: inspectGexf,
    source: gexfSource,
    title: 'Roundtrip static GEXF metadata',
    guide: '../docs/guides/gexf-exchange.html',
    limit:
      'The static GEXF 1.3 subset retains edge kinds and weights as exchange metadata.'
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
  name: 'Roundtrip typed GraphML data',
  render: () => <ExchangeStory key="graphml" format="graphml" />
}
export const GraphmlCompounds = {
  name: 'Inspect GraphML groups and ports',
  render: () => (
    <ExchangeStory key="graphml-compounds" format="graphml-compounds" />
  )
}
export const Gexf = {
  name: 'Roundtrip static GEXF metadata',
  render: () => <ExchangeStory key="gexf" format="gexf" />
}
