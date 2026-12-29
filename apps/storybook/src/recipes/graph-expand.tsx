import {
  getExpandMenuItems,
  Graph,
  GraphContextMenu,
  GraphControls,
  GraphExpand,
  GraphHistory,
  type GraphExpandRef,
  type GraphExpandTexts,
  type GraphNeighborRequest,
  type GraphNeighbors,
  type GraphRef
} from '@graphspotlight/react'
import { useCallback, useRef, useState } from 'react'

// Invented authors and papers. They stand in for your database.
const authors: Record<string, { name: string; papers: readonly number[] }> = {
  ada: { name: 'Ada Moreau', papers: range(1, 64) },
  ben: { name: 'Ben Okafor', papers: [3, 9, 70, 71, 72, 73] },
  cleo: { name: 'Cleo Lindt', papers: [9, 72, 80, 81] },
  dov: { name: 'Dov Hansen', papers: [80, 90] }
}
function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, index) => from + index)
}
interface Item {
  readonly kind: 'author' | 'paper'
  readonly neighbors: number
}
const author = (id: string) => ({
  id,
  label: authors[id]!.name,
  data: { kind: 'author', neighbors: authors[id]!.papers.length } as Item
})
const authorsOf = (paper: number) =>
  Object.keys(authors).filter((id) => authors[id]!.papers.includes(paper))
const paper = (number: number) => ({
  id: `paper-${number}`,
  label: `Paper ${number}`,
  data: { kind: 'paper', neighbors: authorsOf(number).length } as Item,
  attributes: { fill: '#f59e0b' }
})
const wrote = (id: string, number: number) => ({
  id: `${id} wrote ${number}`,
  source: id,
  target: `paper-${number}`
})
const start = {
  nodes: [author('ada'), author('ben'), paper(3)],
  edges: [wrote('ada', 3), wrote('ben', 3)]
}

/** Answers like a server that sends 30 items at a time. */
async function answer({
  node: { id },
  next,
  signal
}: GraphNeighborRequest<Item>): Promise<GraphNeighbors<Item>> {
  await new Promise((resolve) => setTimeout(resolve, 300))
  signal.throwIfAborted()
  const known = authors[id]
  if (!known) {
    const number = Number(String(id).replace('paper-', ''))
    const ids = authorsOf(number)
    return {
      nodes: ids.map(author),
      edges: ids.map((id) => wrote(id, number))
    }
  }
  const from = typeof next === 'number' ? next : 0
  const papers = known.papers.slice(from, from + 30)
  const end = from + papers.length
  const remaining = known.papers.length - end
  return {
    nodes: papers.map(paper),
    edges: papers.map((number) => wrote(String(id), number)),
    ...(remaining > 0 && { next: end, remaining })
  }
}

export function PapersAndAuthors() {
  const expand = useRef<GraphExpandRef>(null)
  const [offline, setOffline] = useState(false)
  const [everywhere, setEverywhere] = useState(false)
  const [opened, setOpened] = useState('Nothing')
  const load = useCallback(
    (request: GraphNeighborRequest<Item>) =>
      offline ? Promise.reject(new Error('No connection')) : answer(request),
    [offline]
  )
  return (
    <>
      <form
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 16,
          marginBottom: 12
        }}
      >
        <button type="button" onClick={() => expand.current?.open('ben')}>
          What did Ben write?
        </button>
        <button
          type="button"
          onClick={() => {
            for (const id of expand.current?.getOpened() ?? [])
              expand.current?.close(id)
          }}
        >
          Close all
        </button>
        <label>
          <input
            type="checkbox"
            checked={everywhere}
            onChange={(event) => setEverywhere(event.target.checked)}
          />{' '}
          Buttons on all nodes
        </label>
        <label>
          <input
            type="checkbox"
            checked={offline}
            onChange={(event) => setOffline(event.target.checked)}
          />{' '}
          Without a connection
        </label>
      </form>
      <Graph<Item>
        graph={start}
        ariaLabel="Papers and authors"
        style={{ width: '100%', height: 600 }}
        onError={() => {}}
      >
        <GraphExpand<Item>
          ref={expand}
          load={load}
          neighborCount={({ data }) => data?.neighbors}
          pageSize={12}
          buttons={everywhere ? 'all' : 'active'}
          onOpenedChange={(ids) => setOpened(ids.join(', ') || 'Nothing')}
        />
        <GraphContextMenu
          items={(target, engine) => getExpandMenuItems(engine, target)}
        />
        <GraphHistory />
        <GraphControls />
      </Graph>
      <output aria-label="Opened">{opened}</output>
    </>
  )
}

const german: GraphExpandTexts = {
  show: 'Nachbarn zeigen',
  showMore: 'Mehr Nachbarn zeigen',
  hide: 'Nachbarn ausblenden',
  stop: 'Laden abbrechen',
  retry: 'Laden fehlgeschlagen. Noch einmal versuchen',
  added: (name, count, left) =>
    `${count} Nachbarn von ${name} ergänzt${left ? `, ${left} weitere` : ''}`,
  none: (name) => `Keine weiteren Nachbarn von ${name}`,
  hidden: (name, count) => `${count} Nachbarn von ${name} ausgeblendet`
}

/**
 * Starts opened, makes room for new nodes and leaves the camera alone. Next to
 * the graph it needs the view.
 */
export function AuthorsInGerman() {
  const [view, setView] = useState<GraphRef<Item> | null>(null)
  return (
    <>
      <Graph
        graph={start}
        onReady={setView}
        ariaLabel="Autoren und Arbeiten"
        style={{ width: '100%', height: 420 }}
      />
      <GraphExpand
        view={view}
        load={answer}
        defaultOpened={['ben']}
        doubleClick={false}
        fitToView={false}
        makeRoom
        labels={german}
      />
    </>
  )
}
