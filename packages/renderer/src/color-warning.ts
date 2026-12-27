// Enough for real palettes. A color per node would only repeat the same news.
const MAX_CHECKED = 1024
const checked = new Set<string>()

/**
 * Warns once about a color that the browser cannot draw. Canvas ignores such a
 * color without an error, so the item would be missing for no visible reason.
 * Without `CSS.supports`, for example in Node.js, it only finds CSS variables.
 */
export function warnUndrawableColor(color: string): void {
  if (checked.has(color) || checked.size >= MAX_CHECKED) return
  checked.add(color)
  const variable = /\bvar\(\s*(--[^\s,)]+)/i.exec(color)?.[1]
  if (!variable && globalThis.CSS?.supports?.('color', color) !== false) return
  console.warn(
    `GraphSpotlight cannot draw the color ${JSON.stringify(color)}. ` +
      (variable
        ? `Canvas does not read CSS variables. Resolve it first, for example with getComputedStyle(element).getPropertyValue(${JSON.stringify(variable)}).`
        : 'It is not a valid CSS color.')
  )
}

const warned = new Set<string>()

/** Prints a warning the first time it comes up. */
export function warnOnce(message: string): void {
  if (warned.has(message) || warned.size >= MAX_CHECKED) return
  warned.add(message)
  console.warn(`GraphSpotlight ${message}`)
}
