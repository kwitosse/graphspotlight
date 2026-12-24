import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountGlowAndFade } from './recipes/glow-and-fade'
import source from './recipes/glow-and-fade?raw'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'glow-and-fade'
}

const names = ['shop', 'orders', 'stock', 'payments']

export const SelectAndHover = {
  name: 'Make selected items glow',
  render: function GlowAndFade() {
    const surface = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<typeof mountGlowAndFade> | null>(null)
    const [selected, setSelected] = useState('orders')
    const [glow, setGlow] = useState(6)
    const [dark, setDark] = useState(false)
    const [fade, setFade] = useState(true)

    useEffect(() => {
      if (!surface.current) return
      const mounted = mountGlowAndFade(surface.current, fade ? 140 : 0)
      demo.current = mounted
      return () => {
        mounted.destroy()
        demo.current = null
      }
    }, [fade])
    useEffect(() => {
      demo.current?.setTheme(dark ? 'dark' : 'light')
    }, [dark, fade])
    useEffect(() => {
      demo.current?.setGlow(glow)
    }, [glow, fade])
    useEffect(() => {
      demo.current?.select(selected)
    }, [selected, fade])

    return (
      <Chrome>
        <h1>Make selected items glow</h1>
        <p>Select a service, then change the glow around it.</p>
        <div className="catalog-controls">
          <label>
            Glow{' '}
            <input
              type="range"
              min={0}
              max={16}
              value={glow}
              onChange={(event) => setGlow(event.currentTarget.valueAsNumber)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={dark}
              onChange={(event) => setDark(event.currentTarget.checked)}
            />{' '}
            Dark theme
          </label>
          <label>
            <input
              type="checkbox"
              checked={fade}
              onChange={(event) => setFade(event.currentTarget.checked)}
            />{' '}
            Fade between states
          </label>
        </div>
        <div
          ref={surface}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Shop services"
        />
        <div className="catalog-controls" role="group" aria-label="Services">
          {names.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={name === selected}
              onClick={() => setSelected(name)}
            >
              {name[0]!.toUpperCase() + name.slice(1)}
            </button>
          ))}
        </div>
        <Source source={source} />
      </Chrome>
    )
  }
}
