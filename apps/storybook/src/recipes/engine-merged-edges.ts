import {
  attachGraphContextMenu,
  attachGraphMergedEdges,
  createGraphEngine,
  getMergeMenuItems,
  getDownloadMenuItems,
  getSelectMenuItems,
  startInitialLayout,
  type GraphMergedEdge,
  type GraphMergedEdgesHandle,
  type GraphMergedEdgesOptions
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Call {
  readonly result: 'ok' | 'error'
}

/** Invented services: from, to, calls, and how many of them failed. */
const calls = [
  ['Shop', 'Cart', 30, 2],
  ['Cart', 'Stock', 12, 0],
  ['Cart', 'Payment', 18, 6],
  ['Payment', 'Mail', 9, 1],
  ['Stock', 'Mail', 2, 0]
] as const

export function mountCalls(
  surface: HTMLElement,
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer<unknown, Call>()
  const engine = createGraphEngine<unknown, Call>({
    graph: {
      nodes: ['Shop', 'Cart', 'Stock', 'Payment', 'Mail'].map((id) => ({
        id,
        label: id
      })),
      edges: calls.flatMap(([source, target, count, failed]) =>
        Array.from({ length: count }, (_, index) => ({
          id: `${source}-${target}-${index}`,
          source,
          target,
          data: { result: index < failed ? 'error' : 'ok' } as const
        }))
      )
    },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    })
  })
  engine.mount(surface)
  startInitialLayout(engine)
  const input = attachGraphInput(surface, engine, renderer)

  /** The view knows every line, also the open ones. */
  const nameOpen = () => {
    const known = [...(engine.viewSnapshot().mergedEdges?.values() ?? [])]
    const names = known
      .filter(({ id, isOpen }) => isOpen && lines.getOpened().includes(id))
      .map(({ edges }) => `${edges[0]!.source} to ${edges[0]!.target}`)
    return `Open: ${names.join(', ') || 'none'}`
  }
  const all: GraphMergedEdgesOptions<Call> = {
    label: ({ edges }: GraphMergedEdge<Call>) => `${edges.length} calls`,
    onOpenedChange: () => report(nameOpen()),
    onError: (error) => report(String(error))
  }
  const lines: GraphMergedEdgesHandle<Call> = attachGraphMergedEdges(
    engine,
    all
  )
  const menu = attachGraphContextMenu(engine, {
    items: (target) => [
      ...getMergeMenuItems(engine, target),
      ...getSelectMenuItems(engine, target),
      ...getDownloadMenuItems(engine, target, { fileName: 'payments' })
    ]
  })

  return {
    openCart: () => lines.open('Shop-Cart-0'),
    close: () => lines.close(),
    /** The lines keep their places. Only what they stand for changes. */
    byResult: () =>
      lines.update({
        ...all,
        by: ({ data }) => data?.result,
        label: ({ edges, value }) => `${edges.length} ${String(value)}`
      }),
    /** Only lines for many calls, all alike, that a double click leaves alone. */
    quiet: () =>
      lines.update({
        ...all,
        minEdges: 10,
        showAmount: false,
        doubleClick: false,
        data: ({ edges }) => edges[0]!.data
      }),
    destroy() {
      lines()
      menu()
      input()
      engine.destroy()
    }
  }
}
