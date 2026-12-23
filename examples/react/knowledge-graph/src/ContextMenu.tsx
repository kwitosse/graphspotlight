import { Icon, type IconName } from './Icon'
import { useEffect, useLayoutEffect, useRef } from 'react'

export interface MenuItem {
  icon: IconName
  label: string
  run(): void
}

export interface MenuState {
  /** Position in the browser window. */
  x: number
  y: number
  title: string
  items: MenuItem[]
}

/** A small menu for right-click, long press and the keyboard menu key. */
export function ContextMenu({
  menu,
  onClose
}: {
  menu: MenuState
  onClose(): void
}) {
  const root = useRef<HTMLDivElement>(null)
  const items = () => [...root.current!.querySelectorAll('button')]

  // Keep the menu inside the window, then hand it the keyboard.
  useLayoutEffect(() => {
    const element = root.current!
    const { width, height } = element.getBoundingClientRect()
    element.style.left = `${Math.max(8, Math.min(menu.x, innerWidth - width - 8))}px`
    element.style.top = `${Math.max(8, Math.min(menu.y, innerHeight - height - 8))}px`
    items()[0]?.focus({ preventScroll: true })
  }, [menu])

  useEffect(() => {
    const closeOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) onClose()
    }
    addEventListener('pointerdown', closeOutside, true)
    addEventListener('wheel', closeOutside, true)
    addEventListener('resize', onClose)
    return () => {
      removeEventListener('pointerdown', closeOutside, true)
      removeEventListener('wheel', closeOutside, true)
      removeEventListener('resize', onClose)
    }
  }, [onClose])

  const move = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    const buttons = items()
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = {
      ArrowDown: (current + 1) % buttons.length,
      ArrowUp: (current - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    buttons[next]?.focus()
  }

  return (
    <div
      ref={root}
      className="menu context-menu"
      role="menu"
      aria-label={menu.title}
      onKeyDown={move}
      onContextMenu={(event) => event.preventDefault()}
    >
      <p aria-hidden="true">{menu.title}</p>
      {menu.items.map(({ icon, label, run }) => (
        <button
          key={label}
          type="button"
          role="menuitem"
          tabIndex={-1}
          onClick={() => {
            onClose()
            run()
          }}
        >
          <Icon name={icon} />
          {label}
        </button>
      ))}
    </div>
  )
}
