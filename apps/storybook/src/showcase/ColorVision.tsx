import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import {
  createCategoricalStyleScale,
  createMeadowTheme
} from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { courses, subjects, type Course } from './courses'
import { useLook } from './look'

// What remains visible, from Machado, Oliveira and Fernandes (2009).
const vision = {
  full: undefined,
  red: '0.152 1.053 -0.205 0 0  0.115 0.786 0.099 0 0  -0.004 -0.048 1.052 0 0  0 0 0 1 0',
  green:
    '0.367 0.861 -0.228 0 0  0.280 0.673 0.047 0 0  -0.012 0.043 0.969 0 0  0 0 0 1 0',
  blue: '1.256 -0.077 -0.179 0 0  -0.078 0.931 0.148 0 0  0.005 0.691 0.304 0 0  0 0 0 1 0'
}

export function ColorVision() {
  const [seen, setSeen] = useState<keyof typeof vision>('green')
  const { theme, interactionStyles, colors } = createMeadowTheme(useLook().mode)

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
        <Choice
          label="Color vision"
          options={[
            { value: 'full', label: 'Full' },
            { value: 'red', label: 'No red' },
            { value: 'green', label: 'No green' },
            { value: 'blue', label: 'No blue' }
          ]}
          value={seen}
          onChange={setSeen}
        />
      </div>
      {vision[seen] && (
        <svg
          aria-hidden="true"
          style={{ position: 'absolute', width: 0, height: 0 }}
        >
          <filter id="color-vision" colorInterpolationFilters="linearRGB">
            <feColorMatrix values={vision[seen]} />
          </filter>
        </svg>
      )}
      <Graph
        className="surface"
        style={{ filter: vision[seen] && 'url(#color-vision)' }}
        ariaLabel="Courses of a school in six colors"
        graph={courses}
        graphUpdatePolicy="preserve"
        theme={theme}
        interactionStyles={interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
      />
    </>
  )
}
