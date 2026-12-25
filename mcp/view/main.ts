import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext
} from '@modelcontextprotocol/ext-apps'
import { version } from '../package.json'
import {
  labelOf,
  META_KEY,
  type Payload,
  type Positions,
  readGraph,
  readPartialGraph
} from '../src/graph'
import { DATA_ID } from '../src/page'
import { GraphView, type ViewEvents } from './graph-view'
import './view.css'

const root = document.documentElement
const element = document.querySelector<HTMLElement>('#view')!
const embedded = document.getElementById(DATA_ID)

if (embedded) showPage(JSON.parse(embedded.textContent) as Payload)
else void connect()

/** Opened as a file: the graph is part of the page. */
function showPage({ graph, positions }: Payload) {
  root.dataset.place = 'page'
  const view = new GraphView(element, {
    saveImage(title, dataUrl) {
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = `${title}.png`
      link.click()
    }
  })
  view.setWheelZoom(true)
  view.show(graph, positions)
}

async function connect() {
  const app = new App(
    { name: 'GraphSpotlight', version },
    { availableDisplayModes: ['inline', 'fullscreen'] }
  )
  const events: ViewEvents = {}
  const view = new GraphView(element, events)
  view.say('Preparing the graph…')

  let payloadId: string | undefined
  let finished = false
  let next: unknown
  let timer: ReturnType<typeof setTimeout> | undefined
  // A change needs the earlier graph, which only the result brings.
  const isNew = (input: unknown): input is Record<string, unknown> =>
    typeof input === 'object' &&
    input !== null &&
    'nodes' in input &&
    !('graph_id' in input)

  app.ontoolinputpartial = ({ arguments: input }) => {
    if (finished || !isNew(input)) return
    next = input
    timer ??= setTimeout(() => {
      timer = undefined
      if (finished) return
      const graph = readPartialGraph(next)
      if (graph.nodes.length > 1) view.show(graph)
    }, 400)
  }
  app.ontoolinput = ({ arguments: input }) => {
    if (finished || !isNew(input)) return
    show({ graph: readGraph(input) })
  }
  app.ontoolresult = async ({ content, isError, _meta }) => {
    if (isError) {
      finish()
      const text = content?.find((block) => block.type === 'text')
      return view.say(
        `The graph could not be shown. ${text?.type === 'text' ? text.text : ''}`
      )
    }
    const payload = _meta?.[META_KEY] as Partial<Payload> | undefined
    // Without it, the arguments are all there is.
    if (!payload?.id) {
      if (!finished) view.say('This app did not pass the graph on.')
      return
    }
    payloadId = payload.id
    try {
      if (payload.graph) show(payload as Payload)
      // The arguments of show_graph already are the whole graph.
      else if (!finished) show(await load(payload.id))
      else if (latest) moved(latest)
    } catch (error) {
      console.error(error)
      view.say('The graph is no longer available. Ask for it again.')
    }
  }
  app.ontoolcancelled = () => {
    if (!finished) view.say('Stopped before the graph was complete.')
    finish()
  }
  app.onhostcontextchanged = () => applyContext(app.getHostContext())

  function finish() {
    finished = true
    clearTimeout(timer)
  }
  let shown = ''
  function show({ graph, positions }: Omit<Payload, 'id'>) {
    finish()
    const text = JSON.stringify(graph)
    // The view may already show it, and the user may have moved something.
    if (text === shown) return latest && moved(latest)
    shown = text
    // These are places in an earlier, incomplete graph.
    latest = undefined
    view.show(graph, positions)
  }

  async function load(id: string): Promise<Payload> {
    let text = ''
    for (;;) {
      const { content, isError, _meta } = await app.callServerTool({
        name: 'load_graph',
        arguments: { graph_id: id, offset: text.length }
      })
      const part = content[0]
      if (isError || part?.type !== 'text' || !part.text)
        throw new Error('The graph could not be loaded.')
      text += part.text
      const { length } = _meta?.[META_KEY] as { length: number }
      if (text.length >= length) return JSON.parse(text) as Payload
    }
  }

  let latest: Positions | undefined
  let saving: ReturnType<typeof setTimeout> | undefined
  function moved(positions: Positions) {
    latest = positions
    clearTimeout(saving)
    if (!payloadId || !app.getHostCapabilities()?.serverTools) return
    const graph_id = payloadId
    // Later changes to this graph start from here.
    saving = setTimeout(() => {
      app
        .callServerTool({
          name: 'save_positions',
          arguments: { graph_id, positions }
        })
        .catch(() => {})
    }, 300)
  }
  events.moved = moved

  function applyContext(context: McpUiHostContext | undefined) {
    if (!context) return
    if (context.theme) applyDocumentTheme(context.theme)
    if (context.styles?.variables)
      applyHostStyleVariables(context.styles.variables)
    const full = context.displayMode === 'fullscreen'
    root.dataset.place = full ? 'fullscreen' : 'chat'
    const { top, right, bottom, left } = context.safeAreaInsets ?? {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0
    }
    document.body.style.padding = `${top}px ${right}px ${bottom}px ${left}px`
    const size = context.containerDimensions
    const fixed = size && 'height' in size
    root.dataset.fixed = String(!!fixed)
    root.style.setProperty(
      '--most',
      size && 'maxHeight' in size && size.maxHeight
        ? `${size.maxHeight}px`
        : '100000px'
    )
    view.setWheelZoom(full)
  }

  try {
    await app.connect()
  } catch (error) {
    console.error(error)
    return view.say('This page belongs into a chat with an AI assistant.')
  }
  const can = app.getHostCapabilities()
  const context = app.getHostContext()
  let telling: ReturnType<typeof setTimeout> | undefined
  if (can?.updateModelContext) {
    events.selected = (graph, nodes) => {
      clearTimeout(telling)
      telling = setTimeout(() => {
        const names = nodes
          .slice(0, 20)
          .map((node) => `${labelOf(node)} (ID ${node.id})`)
        const text =
          names.length > 0
            ? `Selected by the user in the graph "${graph.title}": ${names.join(', ')}${nodes.length > names.length ? ` and ${nodes.length - names.length} more` : ''}.`
            : `Nothing is selected in the graph "${graph.title}".`
        app
          .updateModelContext({ content: [{ type: 'text', text }] })
          .catch(console.error)
      }, 300)
    }
  }
  if (can?.message)
    events.ask = async (graph, nodes) => {
      const names = nodes.slice(0, 5).map((node) => `"${labelOf(node)}"`)
      const more = nodes.length - names.length
      try {
        // VS Code puts the selection into its input and takes no question
        // while there is something in it. The question names the nodes anyway.
        clearTimeout(telling)
        if (can.updateModelContext)
          await app.updateModelContext({ content: [] }).catch(console.error)
        const { isError } = await app.sendMessage({
          role: 'user',
          content: [
            {
              type: 'text',
              text: `Tell me more about ${names.join(', ')}${more > 0 ? ` and ${more} more` : ''} in the graph "${graph.title}".`
            }
          ]
        })
        view.say(
          isError
            ? 'The question was not accepted. Clear the message you are writing and try again.'
            : ''
        )
      } catch (error) {
        console.error(error)
      }
    }
  if (can?.downloadFile)
    events.saveImage = (title, dataUrl) => {
      app
        .downloadFile({
          contents: [
            {
              type: 'resource',
              resource: {
                uri: `file:///${encodeURIComponent(title)}.png`,
                mimeType: 'image/png',
                blob: dataUrl.slice(dataUrl.indexOf(',') + 1)
              }
            }
          ]
        })
        .catch(console.error)
    }
  root.dataset.images = String(!!can?.downloadFile)
  if (context?.availableDisplayModes?.includes('fullscreen'))
    events.enlarge = () => {
      const mode =
        app.getHostContext()?.displayMode === 'fullscreen'
          ? 'inline'
          : 'fullscreen'
      app.requestDisplayMode({ mode }).catch(console.error)
    }
  applyContext(context)
}
