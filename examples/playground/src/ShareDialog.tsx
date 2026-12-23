import { useEffect, useRef, useState } from 'react'
import { useCopy } from './hooks'
import { createShareHash, LONG_LINK, MAX_LINK, type Draft } from './share'

export function ShareDialog({
  draft,
  onClose
}: {
  draft: Draft
  onClose(): void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [link, setLink] = useState<string | null>(null)
  const [state, copy] = useCopy()

  useEffect(() => {
    const element = dialog.current!
    if (!element.open) element.showModal()
    let current = true
    void createShareHash(draft).then((hash) => {
      if (current)
        setLink(
          location.origin + location.pathname.replace(/index\.html$/, '') + hash
        )
    })
    return () => {
      current = false
    }
  }, [draft])

  const tooLong = link !== null && link.length > MAX_LINK
  return (
    <dialog
      ref={dialog}
      className="share"
      aria-labelledby="share-title"
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop has the dialog itself as its target.
        if (event.target === dialog.current) dialog.current.close()
      }}
    >
      <div>
        <h2 id="share-title">Share this graph</h2>
        {tooLong ? (
          <p>
            There is too much data for a link. Share the file you started from,
            or copy the code instead.
          </p>
        ) : (
          <>
            <p>
              <strong>Your data is in the link.</strong> Anyone who gets it can
              read everything in the text field, comments included.
            </p>
            <p>
              Nothing is uploaded. The data comes after the # in the address,
              and browsers do not send that part to a website.
            </p>
            <div className="link">
              <input
                aria-label="Link"
                readOnly
                value={link ?? ''}
                onFocus={(event) => event.target.select()}
              />
              <button
                type="button"
                className="button primary"
                disabled={!link}
                onClick={() => copy(link!)}
              >
                {state === 'done'
                  ? 'Copied'
                  : state === 'failed'
                    ? 'Copy by hand'
                    : 'Copy link'}
              </button>
            </div>
            {link !== null && link.length > LONG_LINK && (
              <p className="warning">
                This link has {link.length.toLocaleString('en')} characters.
                Some chat and mail apps cut links this long, so test it first.
              </p>
            )}
          </>
        )}
        <div className="share-actions">
          {!tooLong && link && typeof navigator.share === 'function' && (
            <button
              type="button"
              className="button"
              onClick={() =>
                // Closing the system sheet rejects, which is not an error here.
                void navigator
                  .share({ title: draft.title || 'Graph', url: link })
                  .catch(() => {})
              }
            >
              Send to an app
            </button>
          )}
          <button
            type="button"
            className="button"
            onClick={() => dialog.current?.close()}
          >
            Close
          </button>
        </div>
      </div>
    </dialog>
  )
}
