import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountGroupNodeTemplate,
  type GroupTemplateReadout,
  type GroupTemplateView
} from './recipes/group-node-template'
import source from './recipes/group-node-template?raw'

export default {
  title: 'Groups/Templates and layout',
  id: 'group-node-template',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

type Recipe = ReturnType<typeof mountGroupNodeTemplate>

export const InspectGroup = {
  name: 'Draw a custom shape for a node group',
  render: function GroupNodeTemplate() {
    const host = useRef<HTMLDivElement>(null)
    const recipe = useRef<Recipe>()
    const [state, setState] = useState<GroupTemplateReadout>()
    const [capture, setCapture] = useState<ReturnType<Recipe['capture']>>()
    useEffect(() => {
      if (!host.current) return
      const mounted = mountGroupNodeTemplate(host.current, setState)
      recipe.current = mounted
      return () => {
        recipe.current = undefined
        mounted.destroy()
      }
    }, [])

    return (
      <Chrome>
        <h1>Draw a custom shape for a node group</h1>
        <p>
          Intake and Dispatch are drawn as a pair of plates. Click a plate, then
          its cut corner, to see what counts as a hit. Switch to plain circles
          to compare.{' '}
          <a href="../docs/concepts/group-node-template.html">
            Read the recipe notes
          </a>
          .
        </p>
        <div className="catalog-controls">
          <label>
            Frame{' '}
            <select
              value={state?.view ?? 'overview'}
              onChange={(event) =>
                recipe.current?.setView(
                  event.currentTarget.value as GroupTemplateView
                )
              }
            >
              <option value="overview">Overview</option>
              <option value="at edge">At the edge</option>
              <option value="outside">Outside the viewport</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => setCapture(recipe.current?.capture())}
          >
            Capture viewport
          </button>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Relay pair graph"
          style={{
            height: 248,
            border: 0,
            outline: '1px solid var(--product-line)',
            overflow: 'hidden'
          }}
          data-paint={JSON.stringify({
            cards: state?.cards ?? [],
            backgrounds: state?.backgrounds ?? 0
          })}
        />
        <output aria-label="Graph pick" data-picks={state?.picks}>
          {state?.lastPick}
        </output>
        <p>
          Template bodies drawn {state?.cards.length ?? 0} · Group backgrounds
          drawn {state?.backgrounds ?? 0}
        </p>
        {capture && (
          <section aria-label="Group export">
            <p>
              PNG and SVG omit the live HTML control. The graph crop reports the
              background layer without crop bounds.
            </p>
            <div className="catalog-controls">
              <a href={capture.png.dataUrl} download="relay-pair.png">
                Viewport PNG (2×)
              </a>
              <a href={capture.svg.dataUrl} download="relay-pair.svg">
                Viewport SVG
              </a>
              <a
                href={capture.graphCrop.dataUrl}
                download="relay-crop.svg"
                data-unbounded={capture.graphCrop.unboundedLayerIds.join(', ')}
              >
                Graph crop SVG
              </a>
            </div>
          </section>
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
