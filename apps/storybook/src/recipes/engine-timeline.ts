import {
  attachGraphTimeline,
  createGraphEngine,
  startInitialLayout,
  type GraphItemTime,
  type GraphTime,
  type GraphTimelineHandle,
  type GraphTimelineOptions,
  type GraphTimelineTexts,
  type GraphTimeSource,
  type GraphTimeSpan
} from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

// Invented servers, with the step in which each one runs.
const upgrade: GraphTimeSpan = { from: 2, to: 5 }
const servers: Record<string, GraphItemTime> = {
  Proxy: null,
  'Server 1': { to: 4 },
  'Server 2': 3,
  Migration: upgrade
}
const times: GraphTimeSource = {
  nodeTime: ({ id }) => servers[id],
  edgeTime: ({ id }) => (id === 'copy' ? upgrade : null)
}
const labels: GraphTimelineTexts = {
  group: 'Upgrade',
  play: 'Play the upgrade',
  pause: 'Stop the upgrade',
  time: 'Step'
}
const firstStep: GraphTime = 1

/** The timeline behind the React component, for an app without React. */
export function mountUpgrade(
  container: HTMLElement,
  timelineElement: HTMLElement,
  report: (state: string) => void
) {
  const engine = createGraphEngine({
    graph: {
      nodes: Object.keys(servers).map((id) => ({ id, label: id })),
      edges: [
        { id: 'old', source: 'Proxy', target: 'Server 1' },
        { id: 'new', source: 'Proxy', target: 'Server 2' },
        { id: 'copy', source: 'Server 1', target: 'Migration' },
        { id: 'fill', source: 'Migration', target: 'Server 2' }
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

  const options: GraphTimelineOptions = {
    ...times,
    labels,
    range: [firstStep, 6],
    step: 1,
    defaultTime: firstStep,
    autoPlay: false,
    playDurationMs: 5000,
    formatTime: (step) => `Step ${step}`,
    onTimeChange: () => show(),
    onPlayingChange: () => show(),
    onError: (error) => report(String(error))
  }
  const timeline: GraphTimelineHandle = attachGraphTimeline(
    timelineElement,
    engine,
    options
  )
  const show = () =>
    report(
      `Step ${timeline.getTime()}, ${timeline.isPlaying() ? 'playing' : 'paused'}`
    )
  show()

  return {
    toggle: () => (timeline.isPlaying() ? timeline.pause() : timeline.play()),
    restart: () => timeline.setTime(firstStep),
    slower: () => timeline.update({ ...options, playDurationMs: 15_000 }),
    destroy() {
      timeline()
      engine.destroy()
    }
  }
}
