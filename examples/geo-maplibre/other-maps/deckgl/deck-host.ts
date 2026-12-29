import type {
  Deck,
  DeckProps,
  PickingInfo,
  WebMercatorViewport
} from '@deck.gl/core'
import type {
  MapHost,
  MapHostEvents
} from '@graphspotlight/adapter-maplibre/map'

/**
 * Connects deck.gl with one `MapView`. Give `props` to the deck, then call
 * `connect` with it. The deck must own its camera through `initialViewState`.
 */
export function createDeckHost() {
  let deck: Deck | null = null,
    events: MapHostEvents | null = null,
    camera = '',
    request = 0,
    moves = 0
  const viewport = () => deck?.getViewports()[0] as WebMercatorViewport
  const report = (
    type: 'click' | 'hover',
    { x, y }: PickingInfo,
    { srcEvent }: { srcEvent: Event }
  ) => events?.[type]({ x, y }, srcEvent as MouseEvent)
  const show = (
    { longitude, latitude, zoom }: WebMercatorViewport | Camera,
    duration: number
  ) =>
    deck?.setProps({
      initialViewState: {
        longitude,
        latitude,
        zoom,
        transitionDuration: duration,
        // Without a difference deck.gl keeps the camera that the user moved.
        move: ++moves
      }
    } as DeckProps)

  const props: DeckProps = {
    onAfterRender() {
      const view = viewport()
      if (!view || !events) return
      const { longitude, latitude, zoom, width, height } = view,
        next = [longitude, latitude, zoom, width, height].join()
      if (camera !== next) events.move()
      camera = next
      events.frame()
    },
    onClick: (info, event) => report('click', info, event),
    onHover: (info, event) => report('hover', info, event)
  }
  return {
    props,
    connect(owner: Deck, element: HTMLElement): MapHost {
      deck = owner
      return {
        element,
        unsupported() {
          const view = viewport()
          if (!view) return 'view-not-set'
          return view.bearing || view.pitch ? 'rotated' : null
        },
        getCamera() {
          const { longitude, latitude, zoom } = viewport()
          return { longitude, latitude, zoom, minZoom: 0, maxZoom: 20 }
        },
        project({ longitude, latitude }) {
          const [x, y] = viewport().project([longitude, latitude])
          return { x, y }
        },
        unproject({ x, y }) {
          const [longitude, latitude] = viewport().unproject([x, y])
          return { longitude, latitude }
        },
        moveTo: ({ duration, ...target }) => show(target, duration),
        fitBounds({ west, south, east, north }, { duration, ...options }) {
          show(
            viewport().fitBounds(
              [
                [west, south],
                [east, north]
              ],
              options
            ),
            duration
          )
        },
        requestFrame() {
          cancelAnimationFrame(request)
          request = requestAnimationFrame(() => owner.redraw('graph'))
        },
        listen(next) {
          const leave = () => next.leave()
          events = next
          element.addEventListener('mouseleave', leave)
          return () => {
            events = null
            cancelAnimationFrame(request)
            element.removeEventListener('mouseleave', leave)
          }
        }
      }
    }
  }
}
interface Camera {
  longitude: number
  latitude: number
  zoom: number
}
