import type { Payload } from './graph'

export const DATA_ID = 'graphspotlight-data'

/** The view as a page of its own, with the graph inside. */
export function createPage(viewHtml: string, payload: Payload): string {
  const json = JSON.stringify(payload).replaceAll('<', '\\u003c')
  const title = payload.graph.title.replace(
    /[&<>]/g,
    (character) => `&#${character.charCodeAt(0)};`
  )
  return viewHtml
    .replace(/<title>.*?<\/title>/, () => `<title>${title}</title>`)
    .replace(
      '</head>',
      () =>
        `<script id="${DATA_ID}" type="application/json">${json}</script></head>`
    )
}
