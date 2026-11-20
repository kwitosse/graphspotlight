import { describe, expect, it } from 'vitest'
import {
  appearanceKey,
  mountAppearance,
  parseAppearance
} from '../examples/shared/product-appearance'

function fixture(stored: string | null = null, denied = false) {
  const root = {
    dataset: { appearancePreference: parseAppearance(stored) },
    style: {}
  } as HTMLElement
  const select = Object.assign(new EventTarget(), {
    value: ''
  }) as HTMLSelectElement
  const media = Object.assign(new EventTarget(), {
    matches: true
  }) as MediaQueryList
  const values = new Map([[appearanceKey, stored]])
  const storage = () => {
    if (denied) throw new Error('Denied')
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      }
    }
  }
  const stop = mountAppearance(root, select, media, storage)
  const choose = (value: string) => {
    select.value = value
    select.dispatchEvent(new Event('change'))
  }
  const system = (dark: boolean) => {
    Object.assign(media, { matches: dark })
    media.dispatchEvent(new Event('change'))
  }
  return { root, select, values, choose, system, stop }
}

describe('playground shell appearance', () => {
  it('accepts only exact preferences and falls back safely', () => {
    for (const value of [null, undefined, '{}', 'DARK', '', 2])
      expect(parseAppearance(value)).toBe('system')
    expect(parseAppearance('light')).toBe('light')
    expect(parseAppearance('dark')).toBe('dark')
    const f = fixture('garbage')
    expect(f.select.value).toBe('system')
    expect(f.root.dataset.graphoraTheme).toBe('dark')
    f.stop()
  })
  it('follows system only when selected and persists returning to System', () => {
    const f = fixture('light')
    f.system(true)
    expect(f.root.dataset.graphoraTheme).toBe('light')
    f.choose('dark')
    f.system(false)
    expect(f.root.dataset.graphoraTheme).toBe('dark')
    expect(f.values.get(appearanceKey)).toBe('dark')
    f.choose('system')
    expect(f.root.dataset.graphoraTheme).toBe('light')
    expect(f.values.get(appearanceKey)).toBe('system')
    f.system(true)
    expect(f.root.style.colorScheme).toBe('dark')
    f.stop()
    f.system(false)
    f.choose('light')
    expect(f.root.dataset.graphoraTheme).toBe('dark')
    expect(f.values.get(appearanceKey)).toBe('system')
  })
  it('keeps local choices usable when storage access throws', () => {
    const f = fixture(null, true)
    expect(f.root.dataset.graphoraTheme).toBe('dark')
    f.choose('light')
    expect(f.root.dataset.graphoraTheme).toBe('light')
    f.system(true)
    expect(f.root.dataset.graphoraTheme).toBe('light')
    f.stop()
  })
})
