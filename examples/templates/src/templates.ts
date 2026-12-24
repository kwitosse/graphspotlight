import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import entries from '../templates.json'

type Demo = ComponentType<{ theme?: 'light' | 'dark' }>
type Source = { name: string; read: () => Promise<string> }

const demos = import.meta.glob<{ default: Demo }>('../*/demo.tsx')
const sources = import.meta.glob<string>(['../*/*.{ts,tsx,css}', '!../src/*'], {
  query: '?raw',
  import: 'default'
})

export interface Template {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly data: string
  readonly Demo: LazyExoticComponent<Demo>
  /** The files to copy, the component first. */
  readonly files: readonly Source[]
  /** Shows how to use the component. */
  readonly usage: Source
}

export const templates: readonly Template[] = entries.map((entry) => {
  const source = (name: string): Source => ({
    name,
    read: sources[`../${entry.id}/${name}`]!
  })
  return {
    ...entry,
    Demo: lazy(demos[`../${entry.id}/demo.tsx`]!),
    files: [
      source(`${entry.id}.tsx`),
      source(`${entry.id}.css`),
      source(`${entry.id}-data.ts`)
    ],
    usage: source('demo.tsx')
  }
})
