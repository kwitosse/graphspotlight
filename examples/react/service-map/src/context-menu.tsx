import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface MenuItem {
  label: string
  run: () => void
}
export interface Menu {
  /** Position inside the map, in CSS pixels. */
  x: number
  y: number
  title: string
  items: MenuItem[]
}

/** GraphSpotlight reports what was clicked. The app owns the menu itself. */
export function ContextMenu(props: { menu: Menu; onClose: () => void }) {
  const { menu, onClose } = props
  const element = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: menu.x, top: menu.y })

  // Keep the whole menu inside the map.
  useLayoutEffect(() => {
    const box = element.current!
    const parent = box.offsetParent!
    setPosition({
      left: Math.max(
        8,
        Math.min(menu.x, parent.clientWidth - box.offsetWidth - 8)
      ),
      top: Math.max(
        8,
        Math.min(menu.y, parent.clientHeight - box.offsetHeight - 8)
      )
    })
  }, [menu])

  // Focus the first action, and give focus back when the menu closes.
  useEffect(() => {
    const before = document.activeElement
    element.current?.querySelector('button')?.focus({ preventScroll: true })
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [menu])
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!element.current?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', close, true)
    return () => document.removeEventListener('pointerdown', close, true)
  }, [onClose])

  return (
    <div
      ref={element}
      className="menu"
      role="menu"
      aria-label={menu.title}
      style={position}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'Escape' || event.key === 'Tab') {
          event.preventDefault()
          onClose()
          return
        }
        const move = { ArrowDown: 1, ArrowUp: -1 }[event.key]
        if (move === undefined) return
        event.preventDefault()
        const buttons = [...element.current!.querySelectorAll('button')]
        const index = buttons.findIndex(
          (button) => button === document.activeElement
        )
        buttons.at((index + move) % buttons.length)?.focus()
      }}
    >
      <p aria-hidden="true">{menu.title}</p>
      {menu.items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          tabIndex={-1}
          onClick={() => {
            onClose()
            item.run()
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
