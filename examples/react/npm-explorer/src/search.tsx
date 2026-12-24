import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from './icon'
import { readRequest } from './link'
import type { Registry, Suggestion } from './registry'

const EXAMPLES: Suggestion[] = [
  { name: 'express', description: 'Many small packages' },
  { name: 'vite', description: 'Few packages' },
  { name: 'eslint', description: 'Long chains' },
  { name: 'jest', description: 'A large tree' }
]

/** A text field with suggestions from npm. Any package name can be typed. */
export function Search({
  registry,
  value,
  onOpen,
  onProject
}: {
  registry: Registry
  /** The package that is shown now. */
  value: string
  onOpen(name: string, version: string): void
  /** Someone pasted a whole package.json into the field. */
  onProject(text: string): void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(value)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [found, setFound] = useState<Suggestion[]>([])
  const [invalid, setInvalid] = useState(false)
  useEffect(() => setText(value), [value])

  const typed = text.trim()
  // The field starts with the current package, which nobody searches for.
  const isNew = typed !== '' && typed !== value
  useEffect(() => {
    if (!open || !isNew) return setFound([])
    const controller = new AbortController()
    const timer = setTimeout(() => {
      registry.search(typed, controller.signal).then(
        (next) => {
          setFound(next)
          setActive(-1)
        },
        // Suggestions only help. Without them the name still works.
        () => {}
      )
    }, 220)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [registry, typed, isNew, open])

  const options = isNew ? found : EXAMPLES
  const isOpen = open && options.length > 0

  function choose(wanted: string) {
    const request = readRequest(wanted)
    setInvalid(!request)
    if (!request) return
    setText(wanted.trim())
    setOpen(false)
    input.current?.blur()
    onOpen(request.name, request.version)
  }

  return (
    <form
      className="search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        choose(isOpen && active >= 0 ? options[active]!.name : text)
      }}
    >
      <Icon name="search" />
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label="Package name"
        aria-expanded={isOpen}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={
          isOpen && active >= 0 ? `${id}-${active}` : undefined
        }
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        placeholder="Package name"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        enterKeyHint="go"
        spellCheck={false}
        value={text}
        onFocus={(event) => {
          event.target.select()
          setActive(-1)
          setOpen(true)
        }}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData('text')
          if (!pasted.trimStart().startsWith('{')) return
          // Before the field changes, so that no suggestion is asked for it.
          event.preventDefault()
          setOpen(false)
          onProject(pasted)
        }}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          setText(event.target.value)
          setInvalid(false)
          setOpen(true)
          setActive(-1)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') return setOpen(false)
          const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
          if (!step || options.length === 0) return
          event.preventDefault()
          setOpen(true)
          const count = options.length + 1
          setActive(((active + 1 + step + count) % count) - 1)
        }}
      />
      <button type="submit" className="button">
        Show
      </button>
      {invalid && (
        <p id={`${id}-error`} className="search-error" role="alert">
          This is not a package name. Try express or react@18.
        </p>
      )}
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label={isNew ? 'Packages on npm' : 'Examples'}
        hidden={!isOpen}
      >
        {options.map(({ name, description }, index) => (
          <li
            key={name}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            // Keeps the focus in the field until the click arrives. Losing it on
            // mousedown would close the list first.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(name)}
          >
            <strong>{name}</strong>
            <span>{description}</span>
          </li>
        ))}
      </ul>
    </form>
  )
}
