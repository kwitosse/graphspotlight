import { useState } from 'react'
import { Chrome, Source } from './Chrome'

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
}

export function DemoStory({ demo }: { demo: Demo }) {
  const [version, setVersion] = useState(0)
  const [showPreview, setShowPreview] = useState(false)
  const [source, setSource] = useState<string>()
  const [error, setError] = useState('')
  const sourceHref = '../source/' + demo.sourcePath

  async function loadCode() {
    try {
      const response = await fetch(sourceHref)
      if (!response.ok) throw new Error('HTTP ' + response.status)
      setSource(await response.text())
      setError('')
    } catch {
      setError('The source could not be loaded. Open it in the source viewer.')
    }
  }

  return (
    <Chrome>
      <h1>{demo.title}</h1>
      <p>{demo.description}</p>
      {demo.prompt && (
        <p>
          <strong>Try it.</strong> {demo.prompt}
        </p>
      )}
      <div className="catalog-controls">
        {showPreview ? (
          <button type="button" onClick={() => setVersion(version + 1)}>
            Reset example
          </button>
        ) : (
          <button
            type="button"
            data-primary
            onClick={() => setShowPreview(true)}
          >
            Run example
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
      {showPreview && (
        <iframe
          key={version}
          className="catalog-preview catalog-frame"
          src={demo.preview}
          title={demo.title}
          sandbox="allow-scripts allow-same-origin allow-downloads"
          referrerPolicy="no-referrer"
        />
      )}
      {source === undefined ? (
        <p>
          <button type="button" onClick={() => void loadCode()}>
            Load public example code
          </button>
        </p>
      ) : (
        <Source source={source} label="Example entry point" />
      )}
      {error && <p role="alert">{error}</p>}
      <p className="muted">{demo.features.join(' · ')}</p>
    </Chrome>
  )
}
