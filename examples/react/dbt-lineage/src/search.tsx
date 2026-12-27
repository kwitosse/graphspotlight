import { useId, useMemo, useRef, useState } from 'react'
import { kindNames } from './labels'
import { search, type Lineage } from './manifest'

export function Search({
  lineage,
  onSelect
}: {
  lineage: Lineage
  onSelect(id: string): void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const found = useMemo(() => search(lineage, text), [lineage, text])
  const isOpen = open && text.trim() !== ''

  function choose(index: number) {
    const item = found[index]
    if (!item) return
    onSelect(item.id)
    setText('')
    setOpen(false)
    input.current?.blur()
  }

  return (
    <form
      className="search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        choose(active)
      }}
    >
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label="Find a model or source"
        aria-expanded={isOpen}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={
          isOpen && found.length > 0 ? `${id}-${active}` : undefined
        }
        placeholder="Find a model or source"
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        value={text}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          setText(event.target.value)
          setActive(0)
          setOpen(true)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') return setOpen(false)
          const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
          if (!step || found.length === 0) return
          event.preventDefault()
          setOpen(true)
          setActive((active + step + found.length) % found.length)
        }}
      />
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label="Matches"
        hidden={!isOpen || found.length === 0}
      >
        {found.map((item, index) => (
          <li
            key={item.id}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            // Keeps the focus in the field until the click arrives.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(index)}
          >
            <strong>{item.title}</strong>
            <span>{kindNames[item.kind]}</span>
          </li>
        ))}
      </ul>
      <p className="no-match" role="status">
        {isOpen && found.length === 0 && 'Nothing has this name.'}
      </p>
    </form>
  )
}
