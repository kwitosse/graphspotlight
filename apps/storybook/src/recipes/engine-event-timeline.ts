import {
  attachGraphEventTimeline,
  type GraphEventTimelineHandle,
  type GraphEventTimelineOptions
} from '@graphspotlight/event-timeline'
import { createGraphEngine, startInitialLayout } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Shift {
  readonly from: number
  readonly to: number
}
// An invented workshop. An edge says who used which machine, in minutes.
const shifts: readonly [person: string, machine: string, ...Shift[]][] = [
  ['Ida', 'Lathe', { from: 0, to: 90 }, { from: 240, to: 300 }],
  ['Tom', 'Lathe', { from: 100, to: 230 }],
  ['Tom', 'Saw', { from: 10, to: 60 }],
  ['Rosa', 'Saw', { from: 70, to: 200 }],
  ['Rosa', 'Press', { from: 210, to: 330 }],
  ['Ida', 'Press', { from: 110, to: 190 }]
]
const names = [
  ...new Set(shifts.flatMap(([person, machine]) => [person, machine]))
]
const clock = (minutes: number) =>
  `${8 + Math.floor(minutes / 60)}:${String(Math.floor(minutes % 60)).padStart(2, '0')}`

/** The timeline behind the React component, for an app without React. */
export function mountWorkshop(
  surface: HTMLElement,
  element: HTMLElement,
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer<unknown, readonly Shift[]>()
  const engine = createGraphEngine<unknown, readonly Shift[]>({
    graph: {
      nodes: names.map((name) => ({ id: name, label: name })),
      edges: shifts.map(([source, target, ...data]) => ({
        id: `${source} at the ${target}`,
        source,
        target,
        data
      }))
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

  const options: GraphEventTimelineOptions<unknown, readonly Shift[]> = {
    // An edge can have several events, and an event can last.
    edgeTime: (edge) => edge.data,
    // The numbers are minutes since 8 o'clock.
    formatTime: clock,
    onPinnedChange: (ids) => report(`Pinned: ${ids.join(', ')}`),
    onRangeChange: ([from, to]) => report(`${clock(from)} to ${clock(to)}`),
    onError: (error) => report(String(error))
  }
  const timeline: GraphEventTimelineHandle<unknown, readonly Shift[]> =
    attachGraphEventTimeline(element, engine, options)
  return {
    firstTwoHours() {
      const [, end] = timeline.getRange() ?? [0, 0]
      if (end > 120) timeline.setRange([0, 120])
      else timeline.showAll()
    },
    byKind: () => timeline.update({ ...options, groupBy: kindOf }),
    destroy() {
      timeline()
      input()
      engine.destroy()
    }
  }
}
const machines = new Set(shifts.map(([, machine]) => machine))
const kindOf = ({ id }: { readonly id: string | number }) =>
  machines.has(String(id)) ? 'Machines' : 'People'
