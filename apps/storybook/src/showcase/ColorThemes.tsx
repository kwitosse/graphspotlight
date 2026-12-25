import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import {
  createCategoricalStyleScale,
  createEmberTheme,
  createFjordTheme,
  createGraphiteTheme,
  createMeadowTheme,
  createOrchidTheme
} from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { courses, subjects, type Course } from './courses'
import { useLook } from './look'

const themes = {
  Fjord: createFjordTheme,
  Meadow: createMeadowTheme,
  Ember: createEmberTheme,
  Orchid: createOrchidTheme,
  Graphite: createGraphiteTheme
}

export function ColorThemes() {
  const page = useLook().mode
  const [name, setName] = useState<keyof typeof themes>('Fjord')
  const [mode = page, setMode] = useState<'light' | 'dark'>()

  const { theme, interactionStyles, colors } = themes[name](mode)
  const scale = useMemo(
    () =>
      createCategoricalStyleScale({
        categories: subjects,
        colors,
        missing: theme.edge.stroke
      }),
    [colors, theme]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'subject',
          appearance: ({ data }: { data?: Course }) => ({
            node: { fill: scale.map(data?.subject) }
          })
        }
      ]
    }),
    [scale]
  )

  return (
    <>
      <div className="toolbar">
        <label>
          Theme{' '}
          <select
            value={name}
            onChange={(event) =>
              setName(event.currentTarget.value as keyof typeof themes)
            }
          >
            {Object.keys(themes).map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
        <Choice
          label="Background"
          options={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' }
          ]}
          value={mode}
          onChange={setMode}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Courses of a school and the courses they build on"
        graph={courses}
        graphUpdatePolicy="preserve"
        theme={theme}
        interactionStyles={interactionStyles}
        styleRules={styleRules}
        defaultSelection={{ selectedNodeIds: ['Physics'] }}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
      />
    </>
  )
}
