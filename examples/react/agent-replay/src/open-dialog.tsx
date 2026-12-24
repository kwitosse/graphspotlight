import { useEffect, useRef } from 'react'

export function OpenDialog({
  problem,
  onFiles,
  onClose
}: {
  problem: string | null
  onFiles(files: File[]): void
  onClose(): void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="open"
      aria-labelledby="open-title"
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop has the dialog itself as its target.
        if (event.target === dialog.current) dialog.current.close()
      }}
    >
      <h2 id="open-title">Watch your own session</h2>
      <p>
        Claude Code saves every session on your computer as a{' '}
        <code>.jsonl</code> file, in one folder for each project:
      </p>
      <pre>~/.claude/projects/</pre>
      <p>
        Choose a session file, or drop it anywhere on this page. For subagents,
        add the files from the folder with the same name.
      </p>
      <p className="problem" role="status">
        {problem}
      </p>
      <div className="actions">
        <label className="button primary file">
          Choose files
          <input
            type="file"
            multiple
            accept=".jsonl,.json,application/jsonl"
            onChange={({ target }) => {
              const files = [...(target.files ?? [])]
              // Choosing the same file again should read it again.
              target.value = ''
              if (files.length > 0) onFiles(files)
            }}
          />
        </label>
        <button
          type="button"
          className="button quiet"
          onClick={() => dialog.current?.close()}
        >
          Cancel
        </button>
      </div>
      <p className="hint">
        The files stay in this browser. Nothing is uploaded, and there is no
        link to share them. The page shows prompts, commands and file contents.
        A saved image shows their names and first words, so look at it before
        you pass it on.
      </p>
    </dialog>
  )
}
