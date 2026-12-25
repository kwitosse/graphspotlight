---
title: Test a React Component With a Graph
description: Test a React component that contains a graph with Vitest and Testing Library, and keep Playwright for what needs a real browser.
---

# Test a component that contains a graph

A graph is drawn on a canvas, so a test cannot find a node in the drawing. It can
find it in the [hidden list](../concepts/accessibility-and-input.md#built-in-item-list)
that `Graph` keeps for keyboards and screen readers. That works in Vitest without
a browser, and in Playwright.

| Question                                               | Test with  |
| ------------------------------------------------------ | ---------- |
| Does my data become the right nodes and edges?         | Vitest     |
| Does a selection open the right details?               | Vitest     |
| Does the graph follow new props?                       | Vitest     |
| Can people click a node, or is something on top of it? | Playwright |
| Do positions, zoom and colors look right?              | Playwright |

Do not replace `Graph` with a mock. The test would then pass even if you hand it
an edge without a node, which the real component rejects.

## Set up Vitest

```sh
npm install -D vitest jsdom @testing-library/react @testing-library/user-event
```

Set the environment in `vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    // Lets Testing Library remove each component after its test.
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: './src/fake-canvas.ts'
  }
})
```

jsdom has no canvas. Without one, `Graph` logs "CanvasGraphRenderer requires a 2D
canvas context", and later updates do not arrive. Save this
as `src/fake-canvas.ts` to fix both:

<<< ../recipes/fake-canvas.ts

It also works with happy-dom.

## Test the component

This component in `src/ServiceMap.tsx` shows the team of the selected service:

```tsx
import { useState } from 'react'
import { Graph, type RawGraph } from '@graphspotlight/react'

export interface Service {
  name: string
  team: string
}

export function ServiceMap({ graph }: { graph: RawGraph<Service> }) {
  const [selected, setSelected] = useState<unknown>()
  const service = graph.nodes.find(({ id }) => id === selected)?.data
  return (
    <>
      <Graph
        graph={graph}
        style={{ height: 400 }}
        ariaLabel="Service map"
        onSelectionChange={({ selectedNodeIds }) =>
          setSelected(selectedNodeIds[0])
        }
      />
      <section aria-label="Details">
        {service
          ? `${service.name}: team ${service.team}`
          : 'Select a service.'}
      </section>
    </>
  )
}
```

In `src/ServiceMap.test.tsx`, each node is an `option` with its label as the name:

```tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { ServiceMap } from './ServiceMap'

const graph = {
  nodes: [
    { id: 's1', label: 'Orders', data: { name: 'Orders', team: 'Shop' } },
    { id: 's2', label: 'Payments', data: { name: 'Payments', team: 'Billing' } }
  ],
  edges: [{ id: 's1-s2', source: 's1', target: 's2' }]
}
const node = (name: string) => screen.findByRole('option', { name })
const details = () => screen.getByRole('region', { name: 'Details' })

it('shows the details of the selected service', async () => {
  render(<ServiceMap graph={graph} />)
  fireEvent.click(await node('Payments'))
  expect(details().textContent).toBe('Payments: team Billing')
})

it('works with the keyboard', async () => {
  const user = userEvent.setup()
  render(<ServiceMap graph={graph} />)
  await node('Orders')
  await user.tab()
  await user.keyboard('{ArrowDown}{Enter}')
  expect(details().textContent).toBe('Payments: team Billing')
})

it('follows new data', async () => {
  const { rerender } = render(<ServiceMap graph={graph} />)
  await node('Payments')
  rerender(<ServiceMap graph={{ nodes: graph.nodes.slice(0, 1), edges: [] }} />)
  await waitFor(() =>
    expect(screen.queryByRole('option', { name: 'Payments' })).toBeNull()
  )
  expect(screen.getByRole('option', { name: 'Orders' })).toBeTruthy()
})
```

Run `npx vitest run`. All three tests should pass.

- Use `fireEvent.click`, not `user.click`. The list takes no pointer input, and
  `user.click` refuses such elements.
- Wait for the first node with `findByRole`. The list appears shortly after the
  first render.
- The list holds at most 100 rows at a time, so keep the test data small.
- `onNodeClick` and `onNodeDoubleClick` react to the drawing only. Test them in
  Playwright.

## Use Playwright for the drawing

The same roles work in a real browser. The list is clipped to one pixel, so send
the click event directly, for example in `e2e/service-map.spec.ts`:

```ts
import { expect, test } from '@playwright/test'

test('shows the details of the selected service', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('option', { name: 'Payments' }).dispatchEvent('click')
  await expect(page.getByRole('region', { name: 'Details' })).toHaveText(
    'Payments: team Billing'
  )
})
```

The tutorial
[Test a canvas graph with Playwright](../../blog/testing-a-canvas-graph-with-playwright/index.html)
continues from here. It clicks a node at its drawn position, checks that new data
moves nothing, and compares the color of one node.

## What these tests do not show

The canvas in Vitest is fake, and the graph has no size there. Positions, zoom,
colors and overlaps are therefore meaningless in these tests. No test here tells
you how the page sounds in a screen reader.

Checked on December 25, 2026 with Vitest 5.1, jsdom 31.3, happy-dom 21.0, React
19.3 and GraphSpotlight 0.1.0-alpha.5.
