import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from './icon'
import { readRequest, type Place } from './link'

const EXAMPLES = [
  { repo: 'pmndrs/zustand', about: 'TypeScript, small' },
  { repo: 'honojs/hono', about: 'TypeScript, many folders' },
  { repo: 'pallets/flask', about: 'Python' },
  { repo: 'labstack/echo', about: 'Go' },
  { repo: 'vitejs/vite', about: 'TypeScript, large' }
]

export function Search({
  value,
  onOpen
}: {
  /** The repository that is shown now. */
  value: string
  onOpen(place: Place): void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(value)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [invalid, setInvalid] = useState(false)
  useEffect(() => setText(value), [value])

  const typed = text.trim().toLowerCase()
  const options =
    typed === '' || text === value
      ? EXAMPLES
      : EXAMPLES.filter(({ repo }) => repo.includes(typed))
  const isOpen = open && options.length > 0

  function choose(wanted: string) {
    const place = readRequest(wanted)
    setInvalid(!place)
    if (!place) return
    setText(place.repo)
    setOpen(false)
    input.current?.blur()
    onOpen(place)
  }

  return (
    <form
      className="search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        choose(isOpen && active >= 0 ? options[active]!.repo : text)
      }}
    >
      <Icon name="search" />
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label="GitHub repository"
        aria-expanded={isOpen}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={
          isOpen && active >= 0 ? `${id}-${active}` : undefined
        }
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        placeholder="owner/name or a GitHub link"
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
          Type a repository such as honojs/hono, or paste its GitHub link.
        </p>
      )}
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label="Examples"
        hidden={!isOpen}
      >
        {options.map(({ repo, about }, index) => (
          <li
            key={repo}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            // Keeps the focus in the field until the click arrives.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(repo)}
          >
            <strong>{repo}</strong>
            <span>{about}</span>
          </li>
        ))}
      </ul>
    </form>
  )
}
