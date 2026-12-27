import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountKeyboardGraph } from './recipes/item-list'
import source from './recipes/item-list?raw'
import { KeyboardServiceMap } from './recipes/react-item-list'
import { PictureOrder } from './recipes/item-list-order'
import orderSource from './recipes/item-list-order?raw'
import reactSource from './recipes/react-item-list?raw'

export default {
  title: 'Interaction and filtering/Keyboard access',
  id: 'graph-item-list',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const UseTheKeyboard = {
  name: 'Use a graph with the keyboard',
  render: function UseTheKeyboardStory() {
    const [access, setAccess] = useState<'on' | 'german' | 'off'>('on')
    return (
      <Chrome>
        <h1>Use a graph with the keyboard</h1>
        <p>
          Press Tab until the graph has the focus. Arrow keys move the focus
          ring, Space selects, and Shift with an arrow key moves a node. Alt
          with an arrow key follows the connections. Type a letter to jump to a
          node.
        </p>
        <div className="catalog-controls">
          <label>
            Keyboard access{' '}
            <select
              value={access}
              onChange={(event) =>
                setAccess(event.target.value as typeof access)
              }
            >
              <option value="on">Built in</option>
              <option value="german">With German texts</option>
              <option value="off">Off</option>
            </select>
          </label>
        </div>
        <KeyboardServiceMap access={access} />
        <Source source={reactSource} />
      </Chrome>
    )
  }
}

export const ReadInPictureOrder = {
  name: 'Read the graph in the order of the picture',
  render: () => (
    <Chrome>
      <h1>Read the graph in the order of the picture</h1>
      <p>
        The keyboard and screen readers follow the order of the data. With an
        order such as columns, they follow the picture instead. Press Tab until
        the graph has the focus, then the arrow keys.
      </p>
      <PictureOrder />
      <Source source={orderSource} />
    </Chrome>
  )
}

export const AttachInTypeScript = {
  name: 'Add keyboard access in plain TypeScript',
  render: function AttachInTypeScriptStory() {
    const host = useRef<HTMLDivElement>(null)
    const [selected, setSelected] = useState('')
    const [zoom, setZoom] = useState(1)
    useEffect(
      () =>
        mountKeyboardGraph(
          host.current!,
          (names) => setSelected(names.join(', ')),
          setZoom
        ),
      []
    )
    return (
      <Chrome>
        <h1>Add keyboard access in plain TypeScript</h1>
        <p>
          Without a component, attach the hidden list to the graph yourself. Tab
          to the graph, select a service and press + to zoom in.
        </p>
        <div
          ref={host}
          role="group"
          aria-label="Service map"
          style={{ width: '100%', height: 260 }}
        />
        <output aria-label="Selected items">{selected || 'None'}</output>
        <p>
          Zoom <output aria-label="Zoom">{Math.round(zoom * 100)}%</output>
        </p>
        <Source source={source} />
      </Chrome>
    )
  }
}
