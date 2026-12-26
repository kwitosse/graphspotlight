import {
  attachGraphLegend,
  createGraphEngine,
  startInitialLayout,
  type GraphLegendHandle,
  type GraphLegendItem,
  type GraphLegendOptions,
  type GraphLegendScale,
  type GraphLegendSection
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createNumericStyleScale,
  createViewport
} from '@graphspotlight/renderer'

interface Host {
  readonly state: 'ok' | 'slow' | null
}
interface Link {
  readonly gigabits: number
  readonly backup: boolean
}

// Your own mapping works like a style scale. Null stands for all other values.
const states: GraphLegendScale = {
  legend: [
    { kind: 'value', input: 'ok', output: '#059669' },
    { kind: 'value', input: 'slow', output: '#d97706' },
    { kind: 'missing', input: null, output: '#64748b' }
  ]
}
const colorOf = (state: unknown) =>
  states.legend.find(({ input }) => input === (state ?? null))?.output

const hosts: Record<string, Host['state']> = {
  Gateway: 'ok',
  Berlin: 'ok',
  Paris: 'slow',
  Madrid: null
}

const texts: Record<string, string> = { ok: 'Fine', slow: 'Slow' }
const stateSection: GraphLegendSection<Host, Link> = {
  title: 'State',
  scale: states,
  nodeValue: (host) => host.data?.state,
  format: (value) => (value === null ? 'No answer' : texts[value]!)
}
const backup: GraphLegendItem<Host, Link> = {
  label: 'Backup line',
  color: '#94a3b8',
  size: 2,
  dashed: true,
  edge: (link) => link.data?.backup === true
}
const widths = createNumericStyleScale({
  domain: [1, 100],
  range: [1, 7],
  missing: 1
})
const speed: GraphLegendSection<Host, Link> = {
  title: 'Gigabit per second',
  scale: widths,
  edgeValue: (link) => link.data?.gigabits
}
const gateway: GraphLegendItem<Host, Link> = {
  label: 'Gateway',
  node: (host) => host.id === 'Gateway'
}

/** The legend behind the React component, for an app without React. */
export function mountNetwork(
  container: HTMLElement,
  legendElement: HTMLElement,
  report: (error: string) => void
) {
  const engine = createGraphEngine<Host, Link>({
    graph: {
      nodes: Object.entries(hosts).map(([id, state]) => ({
        id,
        label: id,
        data: { state }
      })),
      edges: ['Berlin', 'Paris', 'Madrid'].flatMap((target) =>
        [false, true].map((isBackup) => ({
          id: `${target}-${isBackup ? 'backup' : 'main'}`,
          source: 'Gateway',
          target,
          data: { backup: isBackup, gigabits: isBackup ? 10 : 100 }
        }))
      )
    },
    styleRules: {
      nodes: [
        {
          id: 'state',
          appearance: ({ data }) => ({
            node: { fill: String(colorOf(data?.state)) }
          })
        }
      ],
      edges: [
        {
          id: 'backup',
          when: ({ data }) => data?.backup === true,
          appearance: { edge: { strokeDash: [6, 4] } }
        },
        {
          id: 'speed',
          appearance: ({ data }) => ({
            edge: { strokeWidth: widths.map(data?.gigabits) }
          })
        }
      ]
    },
    renderer: new CanvasGraphRenderer(),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    })
  })
  engine.mount(container)
  startInitialLayout(engine)

  const options: GraphLegendOptions<Host, Link> = {
    label: 'Network legend',
    sections: [stateSection, speed, { title: 'Lines', items: [backup] }],
    onError: (error) => report(String(error))
  }
  const legend: GraphLegendHandle<Host, Link> = attachGraphLegend(
    legendElement,
    engine,
    options
  )
  return {
    // Entries that stay in the legend keep what a person has hidden.
    addEntry: () =>
      legend.update({
        ...options,
        sections: [...options.sections, { title: 'Role', items: [gateway] }]
      }),
    destroy() {
      legend()
      engine.destroy()
    }
  }
}
