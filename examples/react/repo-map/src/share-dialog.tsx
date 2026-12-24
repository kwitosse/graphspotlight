import { useEffect, useRef, useState } from 'react'
import { badgeFor } from './link'

export function ShareDialog({
  name,
  address,
  onClose
}: {
  name: string
  address: string
  onClose(): void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  const image = new URL('badge.svg', address.replace(/#.*$/, '')).href
  // The badge shows the newest state, without the file that is selected now.
  const plain = address.replace(/&show=[^&]*/, '')
  return (
    <dialog
      ref={dialog}
      className="project"
      aria-labelledby="share-title"
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop has the dialog itself as its target.
        if (event.target === dialog.current) dialog.current.close()
      }}
    >
      <h2 id="share-title">Share this map</h2>
      <Copy label="Link" text={address} />
      <Copy label="Badge for a README" text={badgeFor(name, plain, image)}>
        <img src={image} width="112" height="20" alt="The badge" />
      </Copy>
      <p className="hint">
        Both open the newest version of the code. Nothing is stored on a server.
      </p>
      <div className="actions">
        <button
          type="button"
          className="button quiet"
          onClick={() => dialog.current?.close()}
        >
          Close
        </button>
      </div>
    </dialog>
  )
}

function Copy({
  label,
  text,
  children
}: {
  label: string
  text: string
  children?: React.ReactNode
}) {
  const field = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState(false)
  async function copy() {
    field.current?.select()
    const done = await navigator.clipboard?.writeText(text).then(
      () => true,
      () => false
    )
    // Without permission the text stays selected, ready to be copied by hand.
    if (!done) return
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className="copy">
      <label>
        <span>
          {label} {children}
        </span>
        <input
          ref={field}
          readOnly
          value={text}
          onFocus={(event) => event.target.select()}
        />
      </label>
      <button type="button" className="button" onClick={() => void copy()}>
        <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
        <span className="sr-only"> {label}</span>
      </button>
    </div>
  )
}
