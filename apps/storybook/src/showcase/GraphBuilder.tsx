import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { CopyCode } from '../Chrome'
import { Example } from '../Example'
import {
  edgeStyles,
  layouts,
  nodeStyles,
  recipeCode,
  recipeProps,
  themes,
  type Recipe
} from './graph-recipe'
import { useLook } from './look'

type Options = Record<string, { label: string; group?: string }>

function Pick<Name extends string>({
  label,
  options,
  value,
  onChange
}: {
  label: string
  options: Record<Name, Options[string]>
  value: Name
  onChange: (value: Name) => void
}) {
  const entries = Object.entries<Options[string]>(options)
  const groups = [...new Set(entries.map(([, { group }]) => group))]
  return (
    <label>
      {label}{' '}
      <select
        value={value}
        onChange={(event) => onChange(event.currentTarget.value as Name)}
      >
        {groups.map((group) => {
          const items = entries
            .filter(([, option]) => option.group === group)
            .map(([name, { label }]) => (
              <option key={name} value={name}>
                {label}
              </option>
            ))
          return group ? (
            <optgroup key={group} label={group}>
              {items}
            </optgroup>
          ) : (
            items
          )
        })}
      </select>
    </label>
  )
}

const colors = Object.fromEntries(
  (['light', 'dark'] as const).flatMap((mode) =>
    Object.entries(themes).map(([name, { label }]) => [
      `${name}-${mode}`,
      {
        label: `${label}, ${mode}`,
        group: mode === 'light' ? 'Light' : 'Dark'
      }
    ])
  )
) as Record<`${Recipe['theme']}-${Recipe['mode']}`, Options[string]>

export function GraphBuilder() {
  const page = useLook().mode
  const [choice, setChoice] = useState<
    Omit<Recipe, 'mode'> & { mode?: Recipe['mode'] }
  >({
    layout: 'mind-map',
    theme: 'fjord',
    nodes: 'card',
    edges: 'gradient'
  })
  const { layout, theme, mode = page, nodes, edges } = choice
  const [props, code] = useMemo(() => {
    const recipe = { layout, theme, mode, nodes, edges }
    return [recipeProps(recipe), recipeCode(recipe)]
  }, [layout, theme, mode, nodes, edges])
  const change = (part: Partial<Recipe>) => setChoice({ ...choice, ...part })

  return (
    <Example
      title="Build your own look"
      lead="Combine a layout, colors, node style and line style. The code is ready to paste."
      hint="Change one of the four lists, then copy the code into a React app."
      source={code}
    >
      <div className="toolbar">
        <Pick
          label="Layout"
          options={layouts}
          value={layout}
          onChange={(layout) => change({ layout })}
        />
        <Pick
          label="Colors"
          options={colors}
          value={`${theme}-${mode}`}
          onChange={(value) => {
            const [theme, mode] = value.split('-') as [
              Recipe['theme'],
              Recipe['mode']
            ]
            change({ theme, mode })
          }}
        />
        <Pick
          label="Nodes"
          options={nodeStyles}
          value={nodes}
          onChange={(nodes) => change({ nodes })}
        />
        <Pick
          label="Lines"
          options={edgeStyles}
          value={edges}
          onChange={(edges) => change({ edges })}
        />
      </div>
      {/* Other sizes or another layout start like the copied code does. */}
      <Graph key={layout + nodes} className="surface" {...props} />
      <div className="status">
        <CopyCode key={code} source={code} />
      </div>
    </Example>
  )
}
