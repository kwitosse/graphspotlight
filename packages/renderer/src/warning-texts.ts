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

export const failedImage = (url: string, problem: string): string =>
  `could not load the node image ${JSON.stringify(url.slice(0, 200))}: ${problem}`

export const refusedImage = (error: unknown): string =>
  `cannot show all node images: ${error instanceof Error ? error.message : String(error)}`
