import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { colorMode, watchColorMode } from '../../shared/product-appearance'

/** Follows the light and dark switch of the page. */
export function useDarkMode(): boolean {
  const root = document.documentElement
  return useSyncExternalStore(
    (changed) => watchColorMode(root, changed),
    () => colorMode(root) === 'dark'
  )
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const media = matchMedia(query)
      media.addEventListener('change', changed)
      return () => media.removeEventListener('change', changed)
    },
    () => matchMedia(query).matches
  )
}

/**
 * The value after it has not changed for a moment. A new `version` skips the
 * wait, for changes that are complete at once.
 */
export function useSettled<T>(value: T, delay: number, version: number): T {
  const [settled, setSettled] = useState({ value, version })
  useEffect(() => {
    const timer = setTimeout(() => setSettled({ value, version }), delay)
    return () => clearTimeout(timer)
  }, [value, delay, version])
  if (settled.version === version) return settled.value
  setSettled({ value, version })
  return value
}

/** Copies text and says so for two seconds. */
export function useCopy(): [
  state: 'idle' | 'done' | 'failed',
  copy: (text: string) => void
] {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  return [
    state,
    (text) => {
      const report = (next: 'done' | 'failed') => {
        setState(next)
        clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setState('idle'), 2000)
      }
      if (!navigator.clipboard) return report('failed')
      navigator.clipboard.writeText(text).then(
        () => report('done'),
        () => report('failed')
      )
    }
  ]
}

export function download(name: string, href: string): void {
  const link = document.createElement('a')
  link.href = href
  link.download = name
  link.click()
}

export function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/json' })
  )
  download(name, url)
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
