import { describe, expect, it } from 'vitest'
import {
  mountAppearance,
  parseAppearance
} from '../examples/react/explorer/src/appearance.js'

describe('Explorer app-local appearance lifecycle', () => {
  it('validates exact preferences', () => {
    for (const value of [null, '', 'DARK', '{}', 'system', undefined])
      expect(parseAppearance(value)).toBe('system')
    expect(parseAppearance('dark')).toBe('dark')
    expect(parseAppearance('light')).toBe('light')
  })
  it('cleans up both listeners, ignores explicit OS changes and remounts once', () => {
    const root = {
      dataset: { appearancePreference: 'system', graphoraTheme: '' },
      style: { colorScheme: '' }
    }
    const selectListeners = new Set<() => void>()
    const mediaListeners = new Set<() => void>()
    const select = {
      value: '',
      addEventListener: (_: string, fn: () => void) => selectListeners.add(fn),
      removeEventListener: (_: string, fn: () => void) =>
        selectListeners.delete(fn)
    }
    const media = {
      matches: true,
      addEventListener: (_: string, fn: () => void) => mediaListeners.add(fn),
      removeEventListener: (_: string, fn: () => void) =>
        mediaListeners.delete(fn)
    }
    const reports: string[] = []
    const mount = () =>
      mountAppearance(
        root as unknown as HTMLElement,
        select as unknown as HTMLSelectElement,
        media as unknown as MediaQueryList,
        () => {
          throw Error('denied')
        },
        (mode) => reports.push(mode)
      )
    for (let pass = 0; pass < 3; pass++) {
      root.dataset.appearancePreference = 'system'
      media.matches = true
      const dispose = mount()
      expect(selectListeners.size).toBe(1)
      expect(mediaListeners.size).toBe(1)
      expect(root.dataset.graphoraTheme).toBe('dark')
      select.value = 'light'
      selectListeners.forEach((fn) => fn())
      mediaListeners.forEach((fn) => fn())
      expect(root.dataset.graphoraTheme).toBe('light')
      select.value = 'system'
      selectListeners.forEach((fn) => fn())
      media.matches = false
      mediaListeners.forEach((fn) => fn())
      expect(root.dataset.graphoraTheme).toBe('light')
      dispose()
      expect(selectListeners.size).toBe(0)
      expect(mediaListeners.size).toBe(0)
      const count = reports.length
      mediaListeners.forEach((fn) => fn())
      expect(reports.length).toBe(count)
    }
  })
})
