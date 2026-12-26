import { Graph } from '@graphspotlight/react'
import { useMemo, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  describeValues,
  openDiagram,
  samples,
  type DiagramFormat
} from './recipes/diagram-import'
import source from './recipes/diagram-import?raw'

export default {
  title: 'Editing, import and export/Mermaid and Graphviz',
  id: 'diagram-import'
}

export const MermaidAndGraphviz = {
  name: 'Open Mermaid and Graphviz diagrams',
  render: function DiagramImport() {
    const [format, setFormat] = useState<DiagramFormat>('mermaid')
    const [text, setText] = useState(samples.mermaid)
    const [details, setDetails] = useState('')
    const { opened, document, notes } = useMemo(
      () => openDiagram(format, text),
      [format, text]
    )
    // The last readable diagram stays while a mistake is being fixed.
    const shown = useRef(document)
    if (document) shown.current = document

    return (
      <Chrome>
        <h1>Open Mermaid and Graphviz diagrams</h1>
        <p>
          Edit the text and watch the graph follow. Select a node to see the
          values from the file.
        </p>
        <div className="catalog-controls" role="group" aria-label="Format">
          {(['mermaid', 'dot'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={format === value}
              onClick={() => {
                setFormat(value)
                setText(samples[value])
                setDetails('')
              }}
            >
              {value === 'dot' ? 'Graphviz' : 'Mermaid'}
            </button>
          ))}
        </div>
        <label>
          Diagram text
          <textarea
            rows={12}
            spellCheck={false}
            aria-invalid={!opened}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        {shown.current && (
          <Graph
            key={format}
            className="catalog-preview"
            graph={shown.current.graph}
            groups={shown.current.groups}
            style={{ height: 360 }}
            ariaLabel={`Diagram with ${shown.current.graph.nodes.length} nodes`}
            onNodeClick={({ nodeId, data }) => {
              const line = shown.current?.lineOfNode(String(nodeId))
              setDetails(`Line ${line}. ${describeValues(data) || 'No values'}`)
            }}
          />
        )}
        {shown.current && (
          <p>
            {[shown.current.title, ...shown.current.groupNames].join(' · ')}
          </p>
        )}
        <p role="status">{details || 'No node selected'}</p>
        <ul aria-label="Notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        <Source source={source} />
      </Chrome>
    )
  }
}
