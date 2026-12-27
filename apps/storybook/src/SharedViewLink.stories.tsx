import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountSharedView, type SharedView } from './recipes/shared-view-link'
import source from './recipes/shared-view-link?raw'

export default {
  title: 'Interaction and filtering/Saved views',
  id: 'shared-view-link',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const OpenAColleaguesView = {
  name: 'Open the view of a colleague from a link',
  render: function OpenAColleaguesView() {
    const sender = useRef<HTMLDivElement>(null)
    const recipient = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<typeof mountSharedView>>()
    const [state, setState] = useState<SharedView>()
    useEffect(() => {
      if (!sender.current || !recipient.current) return
      const mounted = mountSharedView(
        sender.current,
        recipient.current,
        setState
      )
      demo.current = mounted
      return () => mounted.destroy()
    }, [])
    return (
      <Chrome>
        <h1>Open the view of a colleague from a link</h1>
        <p>
          The link holds a random reference and nothing about the graph. Your
          server checks who asks and returns the view with its camera,
          selection, groups and filters.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => demo.current?.share()}>
            Share the view of Ana
          </button>
          <button
            type="button"
            disabled={!state?.link}
            onClick={() => demo.current?.open('ben')}
          >
            Open it as Ben
          </button>
          <button
            type="button"
            disabled={!state?.link}
            onClick={() => demo.current?.open('ben', 'without stock')}
          >
            Open it after Stock was removed
          </button>
          <button
            type="button"
            disabled={!state?.link}
            onClick={() => demo.current?.open('guest')}
          >
            Open it without access
          </button>
        </div>
        <p>
          <output aria-label="Link">{state?.link}</output>
        </p>
        <h2>Ana</h2>
        <div
          ref={sender}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Services of Ana"
        />
        <h2>Ben</h2>
        <div role="status">
          <p>{state?.message}</p>
          <ul>
            {state?.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
        <div
          ref={recipient}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Services of Ben"
        />
        <p>
          Visible:{' '}
          <output aria-label="Visible">{state?.visible.join(', ')}</output>.
          Selected:{' '}
          <output aria-label="Selected">{state?.selected.join(', ')}</output>.
        </p>
        <Source source={source} />
      </Chrome>
    )
  }
}
