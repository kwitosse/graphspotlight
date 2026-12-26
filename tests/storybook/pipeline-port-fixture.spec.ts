import { expect, test } from '@playwright/test'
import { pictureSettled } from '../e2e/support/paint.js'

test('routes the pipeline in two orientations and retains the last published diagram after refusal', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(
    '/storybook/iframe.html?id=pipeline-port-fixture--route-review-pipeline'
  )
  const result = page.getByRole('status', { name: 'Routing outcome' })
  const orientation = page.getByLabel('Orientation')
  const requirement = page.getByLabel('Port requirement')
  const run = page.getByRole('button', { name: 'Route pipeline' })
  const canvas = page
    .getByRole('region', { name: 'Review pipeline' })
    .locator('canvas')
  await expect(result).toHaveText('Applied fixed sides.')
  await expect(page.getByText('Displayed layout: Horizontal')).toBeVisible()
  const image = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  const horizontal = await image()

  await orientation.selectOption('TB')
  await requirement.selectOption('allow-alternative')
  await run.click()
  await expect(result).toHaveText('Applied the permitted alternate.')
  await expect(page.getByText('Displayed layout: Vertical')).toBeVisible()
  await expect.poll(image).not.toEqual(horizontal)
  const accepted = await pictureSettled(canvas)

  await requirement.selectOption('blocked')
  await run.click()
  await expect(result).toHaveText(
    'No path for the fixed assignment. Previous layout retained.'
  )
  await expect(page.getByText('Displayed layout: Vertical')).toBeVisible()
  expect(await image()).toEqual(accepted)
  await page
    .getByText('Port assignments and diagnostics', { exact: true })
    .click()
  await expect(page.getByLabel('Pipeline diagnostics')).toContainText(
    'ELK needs to know the ports. Pass a function as the ports option that returns the sides of each edge.'
  )
  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('details pre code')).toContainText(
    'createLayoutPipeline'
  )
  expect(errors).toEqual([])
})
