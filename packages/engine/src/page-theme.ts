import type {
  RenderColorScheme,
  RenderThemeInput,
  ResolvedTheme
} from '@graphspotlight/renderer'
import {
  namesColor,
  resolveThemeOnPage
} from '@graphspotlight/renderer/internal'

import type { EngineState } from './engine-state.js'

/** What switches pages to another look: a class, a style or a data attribute. */
const SWITCHES = ['class', 'style', 'data-theme', 'data-mode', 'theme']

/** The theme of the app, in the look of the page when it names no colors. */
export const themeOnPage = <NodeData, EdgeData>(
  state: EngineState<NodeData, EdgeData>,
  theme: RenderThemeInput | undefined
): ResolvedTheme => resolveThemeOnPage(theme, state.pageScheme)

/**
 * A graph without colors of its own is light on a light page and dark on a
 * dark one. Reads the page now and, while the graph is mounted, calls back when
 * it changes. Call it again for another theme. Returns whether the page looks
 * different from last time.
 */
export function followPage<NodeData, EdgeData>(
  state: EngineState<NodeData, EdgeData>,
  onChange: () => void
): boolean {
  state.stopFollowingPage?.()
  state.stopFollowingPage = null
  const surface = state.mountOwner?.container
  if (!surface || namesColor(state.ownTheme)) return false
  const document = surface.ownerDocument
  const view = document?.defaultView
  // Hosts in tests and on servers have no page.
  if (!view?.getComputedStyle || !document.documentElement) return false
  const read = () => {
    const before = state.pageScheme
    state.pageScheme = pageScheme(surface, view)
    return state.pageScheme !== before
  }
  const hasChanged = read()
  const update = () => {
    if (read()) onChange()
  }

  const observer = view.MutationObserver && new view.MutationObserver(update)
  for (let at = surface.parentElement; at; at = at.parentElement)
    observer?.observe(at, { attributes: true, attributeFilter: SWITCHES })
  const system = view.matchMedia?.('(prefers-color-scheme: dark)')
  // Pages often fade from one color to the other, or load their styles late.
  const faded = ({ propertyName }: TransitionEvent) => {
    if (propertyName.startsWith('background')) update()
  }
  system?.addEventListener?.('change', update)
  document.addEventListener('transitionend', faded)
  view.addEventListener('load', update)
  state.stopFollowingPage = () => {
    observer?.disconnect()
    system?.removeEventListener?.('change', update)
    document.removeEventListener('transitionend', faded)
    view.removeEventListener('load', update)
  }
  return hasChanged
}

function pageScheme(surface: HTMLElement, view: Window): RenderColorScheme {
  for (let at: Element | null = surface; at; at = parentOf(at)) {
    const isDark = looksDark(view.getComputedStyle(at).backgroundColor)
    if (isDark !== undefined) return isDark ? 'dark' : 'light'
  }
  // The color of an empty page. It is dark only if the page allows that.
  const { documentElement } = surface.ownerDocument
  const probe = surface.ownerDocument.createElement('div')
  probe.style.display = 'none'
  probe.style.backgroundColor = 'Canvas'
  documentElement.append(probe)
  const isDark = looksDark(view.getComputedStyle(probe).backgroundColor)
  probe.remove()
  return isDark ? 'dark' : 'light'
}

function parentOf({ parentElement, parentNode }: Element): Element | null {
  const isShadow =
    typeof ShadowRoot !== 'undefined' && parentNode instanceof ShadowRoot
  return isShadow ? parentNode.host : parentElement
}

/** Undefined for a color that lets the one behind it through. */
function looksDark(color: string): boolean | undefined {
  const [, space, values] = /^([\w-]+)\((.*)\)$/.exec(color) ?? []
  if (!space || !values) return undefined
  const [first = 0, second = 0, third = 0, alpha = 1] = (
    values.replace(/^[a-z][\w-]* /, '').match(/none|-?[\d.]+(?:e-?\d+)?/g) ?? []
  ).map((value) => Number(value) || 0)
  if (alpha < 0.5) return undefined
  // These start with the lightness as the eye sees it, others with red.
  if (space.startsWith('ok')) return first < 0.56
  if (space.startsWith('l')) return first < 48
  const light = first * 0.299 + second * 0.587 + third * 0.114
  return light < (space.startsWith('rgb') ? 115 : 0.45)
}
