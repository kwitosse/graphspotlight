import { useState } from 'react'
import { Chrome } from './Chrome'
import { GraphLab } from './GraphLab'

export interface Demo {
  id: string
  title: string
  description: string
  task: string
  section: string
  prompt?: string
  guidePath?: string
  sourcePath: string
  preview: string
  features: string[]
  smallQuery?: Record<string, string | number>
}

export function DemoStory({ demo }: { demo: Demo }) {
  const [version, setVersion] = useState(0)
  const [large, setLarge] = useState(false)
  const sourceHref = '../source/' + demo.sourcePath
  const waterpipe = demo.id === 'vanilla-waterpipe'
  const query = new URLSearchParams({ view: 'storybook' })
  if (!large) {
    for (const [key, value] of Object.entries(demo.smallQuery ?? {}))
      query.set(key, String(value))
  }
  const compactPreview = demo.preview + '?' + query

  return (
    <Chrome compact navigationAfterContent>
      <header className="catalog-title">
        <h1>{demo.title}</h1>
        <p>
          {waterpipe
            ? 'Compare live and forecast traffic. Change utilization or the maximum width to see the pipe update.'
            : (demo.prompt ?? demo.description)}
        </p>
      </header>
      {waterpipe ? (
        <GraphLab pipes />
      ) : (
        <iframe
          key={compactPreview + ':' + version}
          className="catalog-preview catalog-frame"
          src={compactPreview}
          title={demo.title}
          sandbox="allow-scripts allow-same-origin allow-downloads"
          referrerPolicy="no-referrer"
        />
      )}
      <div className="catalog-controls demo-actions">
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
      </div>
    </Chrome>
  )
}
