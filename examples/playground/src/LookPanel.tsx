import type { CSSProperties, ReactNode } from 'react'
import {
  canColor,
  canSize,
  COLORS,
  CONNECTIONS,
  GROUPS,
  isFound,
  OWN,
  ROUTES,
  SPACING,
  type Direction,
  type Field,
  type LayoutName,
  type Resolved,
  type Settings
} from './settings'

const LAYOUTS: {
  id: LayoutName
  label: string
  lines: string
  dots: [number, number][]
}[] = [
  {
    id: 'free',
    label: 'Free',
    lines: 'M10 9 22 14 14 24M22 14 33 8M22 14 32 24',
    dots: [
      [10, 9],
      [22, 14],
      [14, 24],
      [33, 8],
      [32, 24]
    ]
  },
  {
    id: 'layers',
    label: 'Layers',
    lines: 'M8 16 21 8 34 8M8 16 21 24 34 24M21 8 34 24',
    dots: [
      [8, 16],
      [21, 8],
      [21, 24],
      [34, 8],
      [34, 24]
    ]
  },
  {
    id: 'rings',
    label: 'Rings',
    lines: 'M21 16V5M21 16 31 12M21 16 28 26M21 16 14 26M21 16 11 12',
    dots: [
      [21, 16],
      [21, 5],
      [31, 12],
      [28, 26],
      [14, 26],
      [11, 12]
    ]
  },
  {
    id: 'circle',
    label: 'Circle',
    lines: 'M21 5 31 11 31 21 21 27 11 21 11 11Z',
    dots: [
      [21, 5],
      [31, 11],
      [31, 21],
      [21, 27],
      [11, 21],
      [11, 11]
    ]
  },
  {
    id: 'grid',
    label: 'Grid',
    lines: 'M10 9H32M10 23H32M21 9V23',
    dots: [
      [10, 9],
      [21, 9],
      [32, 9],
      [10, 23],
      [21, 23],
      [32, 23]
    ]
  }
]

export function LookPanel({
  settings,
  fields,
  hasOwnShapes,
  hasOwnColors,
  isChanged,
  onChange,
  onReset
}: {
  settings: Resolved
  fields: readonly Field[]
  /** The diagram or file brings shapes or colors of its own. */
  hasOwnShapes: boolean
  hasOwnColors: boolean
  isChanged: boolean
  onChange(change: Settings): void
  onReset(): void
}) {
  const data = fields.filter((field) => !isFound(field))
  return (
    <div className="look-panel">
      <fieldset className="layouts">
        <legend>Arrangement</legend>
        <div>
          {LAYOUTS.map(({ id, label, lines, dots }) => (
            <label key={id}>
              <input
                type="radio"
                name="layout"
                checked={settings.layout === id}
                onChange={() => onChange({ layout: id })}
              />
              <svg viewBox="0 0 42 32" aria-hidden="true">
                <path d={lines} />
                {dots.map(([x, y]) => (
                  <circle key={`${x} ${y}`} cx={x} cy={y} r="2.8" />
                ))}
              </svg>
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      {settings.layout === 'layers' && (
        <Choice
          legend="Direction"
          name="direction"
          value={settings.direction}
          options={[
            ['LR', 'Left to right'],
            ['TB', 'Top to bottom'],
            // The other two only come from a diagram.
            ...(settings.direction === 'RL'
              ? ([['RL', 'Right to left']] as [Direction, string][])
              : settings.direction === 'BT'
                ? ([['BT', 'Bottom to top']] as [Direction, string][])
                : [])
          ]}
          onChange={(direction) => onChange({ direction })}
        />
      )}
      <Row label="Spacing">
        <input
          className="range"
          type="range"
          {...SPACING}
          value={settings.spacing}
          aria-valuetext={`${Math.round(settings.spacing * 100)} percent`}
          style={
            {
              '--fill': `${((settings.spacing - SPACING.min) / (SPACING.max - SPACING.min)) * 100}%`
            } as CSSProperties
          }
          onChange={(event) =>
            onChange({ spacing: Number(event.target.value) })
          }
        />
      </Row>

      <Row label="Color by">
        <select
          value={settings.colorBy}
          onChange={(event) => onChange({ colorBy: event.target.value })}
        >
          {hasOwnColors && <option value={OWN}>As in the original</option>}
          <option value="">One color</option>
          <option value={GROUPS}>Groups found in the graph</option>
          {data.filter(canColor).map(({ name }) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </Row>
      {settings.colorBy === '' && (
        <fieldset className="swatches">
          <legend className="sr-only">Node color</legend>
          {COLORS.map((color, index) => (
            <label key={color} style={{ '--swatch': color } as CSSProperties}>
              <input
                type="radio"
                name="color"
                aria-label={
                  ['Blue', 'Navy', 'Teal', 'Pink', 'Orange', 'Violet'][index]
                }
                checked={settings.color === color}
                onChange={() => onChange({ color })}
              />
            </label>
          ))}
        </fieldset>
      )}
      <Row label="Size by">
        <select
          value={settings.sizeBy}
          onChange={(event) => onChange({ sizeBy: event.target.value })}
        >
          <option value="">One size</option>
          <option value={CONNECTIONS}>Number of connections</option>
          <option value={ROUTES}>Shortest routes through it</option>
          {data.filter(canSize).map(({ name }) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </Row>
      <Choice
        legend="Shape"
        name="shape"
        value={settings.shape}
        options={[
          ...(hasOwnShapes
            ? ([[OWN, 'Original']] as [Resolved['shape'], string][])
            : []),
          ['circle', 'Circle'],
          ['rounded-rect', 'Square'],
          ['diamond', 'Diamond']
        ]}
        onChange={(shape) => onChange({ shape })}
      />
      <Choice
        legend="Edges"
        name="edges"
        value={settings.curved ? 'curved' : 'straight'}
        options={[
          ['straight', 'Straight'],
          ['curved', 'Curved']
        ]}
        onChange={(value) => onChange({ curved: value === 'curved' })}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={settings.edgeLabels}
          onChange={(event) => onChange({ edgeLabels: event.target.checked })}
        />
        Show edge labels
      </label>
      <button
        type="button"
        className="button"
        disabled={!isChanged}
        onClick={onReset}
      >
        Reset look
      </button>
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="row">
      <span>{label}</span>
      {children}
    </label>
  )
}

function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  onChange
}: {
  legend: string
  name: string
  value: T
  options: [T, string][]
  onChange(value: T): void
}) {
  return (
    <fieldset className="row choice">
      <legend>{legend}</legend>
      <div>
        {options.map(([id, label]) => (
          <label key={id}>
            <input
              type="radio"
              name={name}
              checked={value === id}
              onChange={() => onChange(id)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
