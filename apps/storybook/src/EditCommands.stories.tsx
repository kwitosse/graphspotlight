import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountMenuEditor } from './recipes/edit-commands'
import source from './recipes/edit-commands?raw'

export default {
  title: 'Editing, import and export/Clipboard and undo',
  id: 'edit-commands'
}

const buttons = [
  ['select-all', 'Select all'],
  ['copy', 'Copy'],
  ['cut', 'Cut'],
  ['paste', 'Paste'],
  ['duplicate', 'Duplicate'],
  ['delete', 'Delete'],
  ['undo', 'Undo'],
  ['redo', 'Redo']
] as const

export const EditCommands = {
  name: 'Copy, paste, delete and undo',
  render: function EditCommands() {
    const host = useRef<HTMLDivElement>(null)
    const editor = useRef<ReturnType<typeof mountMenuEditor>>()
    const [text, setText] = useState('Click a dish to select it.')
    useEffect(() => {
      if (!host.current) return
      const mounted = mountMenuEditor(host.current, (words, worked = true) =>
        setText(worked ? words : `No change. ${words}`)
      )
      editor.current = mounted
      return () => mounted.destroy()
    }, [])
    return (
      <Chrome>
        <h1>Copy, paste, delete and undo</h1>
        <p>
          Select dishes, also several with Ctrl or Command, and use the usual
          keys or the buttons. Drag a dish or move it with Shift and an arrow
          key. Every change can be undone, also after arranging the menu.
        </p>
        {buttons.map(([command, name]) => (
          <button
            key={command}
            type="button"
            onClick={() => editor.current?.run(command)}
          >
            {name}
          </button>
        ))}
        <button type="button" onClick={() => editor.current?.arrange()}>
          Arrange
        </button>
        <button type="button" onClick={() => editor.current?.moveUp('cake')}>
          Move the cake up
        </button>{' '}
        <label>
          <input
            type="checkbox"
            onChange={(event) => editor.current?.lock(event.target.checked)}
          />{' '}
          Lock the menu
        </label>
        <div
          ref={host}
          role="group"
          aria-label="Menu"
          style={{ height: 380, position: 'relative' }}
        />
        <output>{text}</output>
        <Source source={source} />
      </Chrome>
    )
  }
}
