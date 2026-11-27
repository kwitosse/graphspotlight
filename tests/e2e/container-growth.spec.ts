import { expect, test, type Page } from '@playwright/test'

// ADR 0073, #367: in-flow content next to the canvas must not make a
// min-height graph container grow every frame.

async function trackWindowErrors(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const errors: string[] = []
    ;(window as { __graphoraErrors?: string[] }).__graphoraErrors = errors
    window.addEventListener('error', (event) => errors.push(event.message))
  })
  return () =>
    page.evaluate(
      () => (window as { __graphoraErrors?: string[] }).__graphoraErrors ?? []
    )
}

function measure(page: Page) {
  return page.locator('#graph').evaluate((graph) => {
    const canvas = graph.querySelector('canvas')!
    return {
      container: graph.clientHeight,
      canvas: canvas.getBoundingClientRect().height
    }
  })
}

test('in-flow content beside the canvas leaves the container size stable', async ({
  page
}) => {
  const windowErrors = await trackWindowErrors(page)
  await page.goto('/vanilla/interaction/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-ready', 'true')
  const before = await measure(page)

  const editorHeight = await graph.evaluate((element) => {
    const editor = document.createElement('input')
    editor.setAttribute('aria-label', 'Embedded input')
    element.append(editor)
    return editor.getBoundingClientRect().height
  })

  // Let several frames and observer rounds pass.
  await page.waitForTimeout(600)
  const settled = await measure(page)
  await page.waitForTimeout(600)
  const later = await measure(page)

  expect(later).toEqual(settled)
  expect(settled.container).toBeLessThanOrEqual(
    before.container + editorHeight + 1
  )
  // The inline input's line box can add a pixel or two below it.
  expect(settled.canvas + editorHeight).toBeLessThanOrEqual(settled.container)
  expect(settled.canvas + editorHeight).toBeGreaterThan(settled.container - 4)
  expect(
    (await windowErrors()).filter((message) =>
      message.includes('ResizeObserver')
    )
  ).toEqual([])
})

test('the canvas still fills a container that grows on its own', async ({
  page
}) => {
  await page.goto('/vanilla/interaction/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-ready', 'true')
  const before = await measure(page)

  await graph.evaluate((element) => {
    element.style.minHeight = `${String(element.clientHeight + 120)}px`
  })

  await expect
    .poll(async () => (await measure(page)).canvas)
    .toBeCloseTo(before.container + 120, 0)
  expect((await measure(page)).container).toBe(before.container + 120)
})
