// What `warnLater` prints. Each text follows the word "GraphSpotlight".

export const undrawableColor = (
  color: string,
  /** The CSS variable in it, if there is one. */
  variable: string | undefined
): string =>
  `cannot draw the color ${JSON.stringify(color)}. ` +
  (variable
    ? `Canvas does not read CSS variables. Resolve it first, for example with getComputedStyle(element).getPropertyValue(${JSON.stringify(variable)}).`
    : 'It is not a valid CSS color.')

export const namedTheme = (name: string): string =>
  `ignores the theme ${JSON.stringify(name)}. Pass an object such as GRAPHORA_DARK_THEME from @graphspotlight/renderer.`

export const unusedDrawing = (prop: 'visuals' | 'labels'): string =>
  `ignores \`${prop}\` next to ` +
  '`rendererFactory`. Pass it to the renderer that the factory creates.'

export const unknownIcon = (icon: string): string =>
  `does not know the icon ${JSON.stringify(icon.slice(0, 60))}. Use ` +
  '"server", "document", "image" or SVG path data on a 24 x 24 grid.'

function isForeign(url: string): boolean {
  try {
    return new URL(url, location.href).origin !== location.origin
  } catch {
    return false
  }
}

export const failedImage = (url: string, problem: string): string =>
  `could not load the node image ${JSON.stringify(url.slice(0, 200))}: ${problem}` +
  (/anonymous CORS/.test(problem) && isForeign(url)
    ? '. If the address is right, the server does not let other websites read the image. ' +
      'It can allow that with the header Access-Control-Allow-Origin. If you cannot change the server and need no image in exports, ' +
      'pass `imagesWithoutCors: true` to the renderer.'
    : '')

export const refusedImage = (error: unknown): string =>
  `cannot show all node images: ${error instanceof Error ? error.message : String(error)}`
