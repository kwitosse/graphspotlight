import {
  createGraphRegionOverlay,
  type GraphRegionEvent,
  type RegionSelectionPolicy,
  type RegionSelectionOperation
} from '@graphspotlight/interactions'

/** Both bindings demonstrate the same controller and pointer-transparent feedback. */
export function attachRegionDemo(
  surface: HTMLElement,
  controls: HTMLElement,
  setPolicy: (policy: false | RegionSelectionPolicy) => void
) {
  const document = controls.ownerDocument
  const label = (text: string, input: HTMLElement) => {
    const element = document.createElement('label')
    element.append(document.createTextNode(text), input)
    controls.append(element)
  }
  const enabled = document.createElement('input')
  enabled.type = 'checkbox'
  label('Region selection ', enabled)
  const select = (name: string, values: readonly string[]) => {
    const element = document.createElement('select')
    for (const value of values) {
      const option = document.createElement('option')
      option.value = value
      option.textContent = value
      element.append(option)
    }
    label(name, element)
    return element
  }
  const operation = select('Region operation ', [
    'replace',
    'add',
    'subtract',
    'toggle'
  ])
  const shape = select('Region shape ', ['rectangle', 'polygon'])
  const edges = document.createElement('input')
  edges.type = 'checkbox'
  edges.checked = true
  label('Include edges with both endpoint centers inside ', edges)
  const instructions = document.createElement('p')
  instructions.textContent =
    'Enable, then Shift-drag empty graph space. Polygon follows the pointer. Escape cancels. Nodes and edges use centers, not intersected ink.'
  const output = document.createElement('output')
  output.setAttribute('aria-live', 'polite')
  output.setAttribute('data-region-result', '')
  output.textContent = 'Region selection disabled.'
  controls.append(instructions, output)
  const overlay = createGraphRegionOverlay(surface)
  const change = () =>
    setPolicy(
      enabled.checked
        ? {
            activation: 'shift',
            operation: operation.value as RegionSelectionOperation,
            shape: shape.value as 'rectangle' | 'polygon',
            nodes: true,
            edges: edges.checked ? 'both-endpoints' : 'none'
          }
        : false
    )
  controls.addEventListener('change', change)
  let disposed = false
  return {
    onRegionChange(event: GraphRegionEvent) {
      if (disposed) return
      overlay.update(event)
      surface.dataset.regionPhase = event.phase
      if (event.phase === 'updated' || event.phase === 'started') return
      const ids = event.selection
        ? `Nodes [${event.selection.selectedNodeIds.map(String).join(', ')}]; edges [${event.selection.selectedEdgeIds.map(String).join(', ')}].`
        : ''
      output.textContent = `${event.phase}${event.reason ? `: ${event.reason}` : ''}. ${ids}`
    },
    dispose() {
      if (disposed) return
      disposed = true
      controls.removeEventListener('change', change)
      overlay.dispose()
      controls.replaceChildren()
    }
  }
}
