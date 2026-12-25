import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('shows exactly the files that Storybook runs', () => {
  const guide = readFileSync('docs/guides/explore-step-by-step.md', 'utf8')
  const shown = [...guide.matchAll(/^```tsx?\n\/\/ (.+)\n([\s\S]*?)^```$/gm)]
  const folder = 'apps/storybook/src/recipes/explore/'
  expect(shown.map(([, name]) => name).sort()).toEqual(
    readdirSync(folder).sort()
  )
  for (const [, name, code] of shown)
    expect(code).toBe(readFileSync(folder + name, 'utf8'))
})
