/** The frame of a view: controls above, legend and table below. */
export function createShell(el: HTMLElement, toolbar: HTMLElement) {
  const { ownerDocument: document } = el
  const part = (name: string) => {
    const element = document.createElement('div')
    element.className = name && `graphspotlight-${name}`
    return element
  }
  const root = document.createElement('div')
  root.className = 'graphspotlight'
  const stage = part('stage')
  stage.setAttribute('role', 'region')
  const message = part('message')
  message.setAttribute('role', 'status')
  const legend = part('legend')
  const timeline = part('timeline')
  const events = part('events')
  const table = part('table')
  stage.append(message)
  root.append(toolbar, stage, timeline, events, legend, table)
  el.append(root)
  return { root, stage, message, legend, timeline, events, table }
}
