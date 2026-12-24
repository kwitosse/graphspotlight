import { useEffect, useState } from 'react'
import { createAtlasTheme } from '@graphspotlight/renderer'

const isDark = () => document.documentElement.dataset.graphoraTheme === 'dark'

/** One set of colors for every example, in light and dark. */
const palette = {
  light: {
    blue: { fill: '#e2edff', stroke: '#2855bb' },
    teal: { fill: '#d5f3ec', stroke: '#0b7566' },
    violet: { fill: '#eee5ff', stroke: '#6135a4' },
    amber: { fill: '#ffecc7', stroke: '#955000' },
    red: { fill: '#ffe1e0', stroke: '#bb2525' },
    gray: { fill: '#eef1f6', stroke: '#68778f' }
  },
  dark: {
    blue: { fill: '#1c3357', stroke: '#91bcff' },
    teal: { fill: '#123f3a', stroke: '#61e5cb' },
    violet: { fill: '#37285c', stroke: '#c9b6ff' },
    amber: { fill: '#4b3413', stroke: '#ffd17a' },
    red: { fill: '#54262b', stroke: '#ff9d9b' },
    gray: { fill: '#222d3d', stroke: '#96a6bd' }
  }
}

export type Tone = keyof typeof palette.light

/** Follows the page when it switches between light and dark. */
export function useLook() {
  const [dark, setDark] = useState(isDark)
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(isDark()))
    observer.observe(document.documentElement, {
      attributeFilter: ['data-graphora-theme']
    })
    setDark(isDark())
    return () => observer.disconnect()
  }, [])
  return looks[dark ? 'dark' : 'light']
}

function createLook(mode: 'light' | 'dark') {
  const atlas = createAtlasTheme(mode)
  return {
    mode,
    tones: palette[mode],
    theme: {
      ...atlas.theme,
      backgroundColor: 'transparent',
      node: { ...atlas.theme.node, radius: 22 },
      label: { ...atlas.theme.label, fontSize: 14 }
    },
    interactionStyles: atlas.interactionStyles
  }
}

// Stable references: a new theme object would restyle the graph on each render.
const looks = { light: createLook('light'), dark: createLook('dark') }
