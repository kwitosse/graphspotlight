import { useEffect, useMemo, useRef, useState } from 'react'
import { countDirect, manifestOf, readProject } from './project'
import type { Manifest } from './registry'

/** Reads a package.json and says what npm will learn before it is asked. */
export function ProjectDialog({
  start,
  onShow,
  onClose
}: {
  /** Text that was dropped or pasted somewhere else on the page. */
  start: string
  onShow(manifest: Manifest): void
  onClose(): void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState(start)
  const [withDev, setWithDev] = useState(false)
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal()
  }, [])
  useEffect(() => setText(start), [start])

  const project = useMemo(
    () => (text.trim() ? readProject(text) : null),
    [text]
  )
  const isReady = project !== null && typeof project !== 'string'
  const devCount = isReady ? Object.keys(project.dev).length : 0
  const manifest = isReady ? manifestOf(project, withDev) : null
  const count = manifest ? countDirect(manifest) : 0

  return (
    <dialog
      ref={dialog}
      className="project"
      aria-labelledby="project-title"
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop has the dialog itself as its target.
        if (event.target === dialog.current) dialog.current.close()
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!manifest || count === 0) return
          onShow(manifest)
          dialog.current?.close()
        }}
      >
        <h2 id="project-title">Look at your own project</h2>
        <label className="button file">
          Choose package.json
          <input
            type="file"
            accept=".json,application/json"
            onChange={async ({ target }) => {
              const file = target.files?.[0]
              // Choosing the same file again should read it again.
              const content = await file?.text().catch(() => '')
              target.value = ''
              if (content !== undefined) setText(content)
            }}
          />
        </label>
        <textarea
          aria-label="Content of package.json"
          aria-describedby="project-privacy project-problem"
          placeholder="or paste its content here"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <p id="project-problem" className="problem" role="status">
          {typeof project === 'string' && project}
          {isReady &&
            count === 0 &&
            'Only devDependencies are listed. Include them to see a graph.'}
        </p>
        {devCount > 0 && (
          <label className="check">
            <input
              type="checkbox"
              checked={withDev}
              onChange={(event) => setWithDev(event.target.checked)}
            />
            Include {devCount} devDependencies
          </label>
        )}
        <p id="project-privacy" className="hint">
          The file stays in this browser. To find versions, your browser asks
          npm about each package by name,{' '}
          <strong>private names included</strong>. Remove a line if npm should
          not see it. Nothing from the file goes into a link.
        </p>
        <div className="actions">
          <button
            type="submit"
            className="button primary"
            disabled={count === 0}
          >
            Ask npm and show
          </button>
          <button
            type="button"
            className="button quiet"
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  )
}
