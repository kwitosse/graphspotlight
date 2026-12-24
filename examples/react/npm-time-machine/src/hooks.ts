import { useSyncExternalStore } from 'react'
import { colorMode, watchColorMode } from '../../../shared/product-appearance'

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
