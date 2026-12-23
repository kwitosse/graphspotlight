import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import { GraphLab } from './GraphLab'
import pipesSource from './showcase/LinkUtilization?raw'

export interface Demo {
  storyId: string
  id: string
  title: string
  description: string
  task: string
  section: string
  prompt: string
  guidePath?: string
  sourcePath: string
  preview: string
  features: string[]
  smallQuery?: Record<string, string | number>
  counterpart?: { label: string; storyId: string }
}

// These demos use a dedicated graph or shared helpers outside the indexed
// source file. Jump directly to the public symbol used by the demo.
const featuredApi: Record<string, string> = {
  'vanilla-waterpipe': 'createWaterpipeEdgeVisual',
  'react-explorer': 'createHighlightState',
  'react-saved-queries': 'GraphViewFilter',
  'vanilla-saved-queries': 'GraphViewFilter'
}

export function DemoStory({ demo }: { demo: Demo }) {
  const [version, setVersion] = useState(0)
  const [large, setLarge] = useState(false)
  const sourceHref = '../source/' + demo.sourcePath
  const waterpipe = demo.id === 'vanilla-waterpipe'
  const apiFilter = featuredApi[demo.id]
    ? 'q=' + featuredApi[demo.id]
    : 'demo=' + encodeURIComponent(demo.storyId)
  const query = new URLSearchParams({ view: 'storybook' })
  if (!large) {
    for (const [key, value] of Object.entries(demo.smallQuery ?? {}))
      query.set(key, String(value))
  }
  const compactPreview = demo.preview + '?' + query

  return (
    <Chrome compact>
      <header className="example-heading">
        <h1>{demo.title}</h1>
        <p>{demo.description}</p>
      </header>
      {waterpipe ? (
        <GraphLab pipes />
      ) : (
        <iframe
          key={compactPreview + ':' + version}
          className="catalog-preview catalog-frame"
          src={compactPreview}
          title={demo.title}
          sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"
          referrerPolicy="no-referrer"
        />
      )}
      <footer className="example-footer">
        <p className="example-hint">
          <strong>Try it</strong> {demo.prompt}
        </p>
        <div className="demo-links">
          {demo.smallQuery && (
            <button type="button" onClick={() => setLarge(!large)}>
              {large ? 'Return to the small graph' : 'Load larger graph'}
            </button>
          )}
          {!waterpipe && (
            <button
              type="button"
              onClick={() => setVersion((current) => current + 1)}
            >
              Reset example
            </button>
          )}
          <a href={demo.preview} target="_top">
            Open full demo
          </a>
          {demo.counterpart && (
            <a
              href={'./?path=/story/' + demo.counterpart.storyId}
              target="_top"
            >
              {demo.counterpart.label}
            </a>
          )}
          <a href={demo.guidePath ?? '../docs/examples/'} target="_top">
            Guide
          </a>
          <a
            href={
              sourceHref +
              (['angular', 'svelte'].includes(demo.section) ? '' : '.html')
            }
            target="_top"
          >
            Read source
          </a>
          <a
            href={'./?path=/story/api-index--browse-exports&' + apiFilter}
            target="_top"
          >
            Related API
          </a>
        </div>
      </footer>
      {waterpipe && <Source label="Show code" source={pipesSource} />}
    </Chrome>
  )
}
