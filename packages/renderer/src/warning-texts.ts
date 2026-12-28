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
