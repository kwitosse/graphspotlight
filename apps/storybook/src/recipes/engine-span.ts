import {
  attachGraphTimeline,
  createGraphEngine,
  startInitialLayout,
  type GraphTimeSpan
} from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

// Invented shifts, in hours of the day.
const shifts = {
  Ana: { from: 7, to: 13 },
  Bo: { from: 7, to: 15 },
  Cem: { from: 11, to: 19 },
  Dee: { from: 14, to: 22 },
  Eli: { from: 17, to: 22 }
}
const names = Object.keys(shifts) as (keyof typeof shifts)[]

/** The time range behind the React component, for an app without React. */
export function mountShifts(
  container: HTMLElement,
  timelineElement: HTMLElement,
  report: (state: string) => void
) {
  const engine = createGraphEngine<GraphTimeSpan, GraphTimeSpan>({
    graph: {
      nodes: names.map((id) => ({ id, label: id, data: shifts[id] })),
      // Everyone whose shifts overlap, for as long as they do.
      edges: names.flatMap((source, index) =>
        names.slice(index + 1).flatMap((target) => {
          const from = Math.max(shifts[source].from, shifts[target].from)
          const to = Math.min(shifts[source].to, shifts[target].to)
          return from < to
            ? { source, target, directed: false, data: { from, to } }
            : []
        })
      )
    },
    renderer: new CanvasGraphRenderer(),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    })
  })
  engine.mount(container)
  startInitialLayout(engine)

  const timeline = attachGraphTimeline(timelineElement, engine, {
    nodeTime: (person) => person.data,
    edgeTime: (overlap) => overlap.data,
    selectSpan: true,
    defaultSpan: [8, 10],
    compareSelection: true,
    formatTime: (hour) => `${hour}:00`,
    labels: { group: 'Opening hours', from: 'First hour', to: 'Last hour' },
    onSpanChange: () => show()
  })
  const show = () => report(timeline.getSpan()!.join(' to '))
  show()

  return {
    lunch: () => timeline.setSpan([12, 14]),
    destroy() {
      timeline()
      engine.destroy()
    }
  }
}
