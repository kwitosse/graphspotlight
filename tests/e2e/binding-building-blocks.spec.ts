import { expect, test } from '@playwright/test'

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} groups, controls, minimap and tree`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const button = (name: string) =>
      page.getByRole('button', { name, exact: true })
    const closedGroups = page.getByLabel('Closed groups')
    const closedTeams = page.getByLabel('Closed teams')

    const databases = button('Databases')
    await expect(databases).toHaveText('+2')
    await databases.click()
    await expect(closedGroups).toHaveText('None')
    await expect(databases).toHaveAttribute('aria-expanded', 'true')
    await button('Shop').click()
    await expect(closedGroups).toHaveText('shop')
    await expect(button('Shop')).toHaveText('+4')
    await expect(button('Shop')).toBeFocused()
    await button('Open all groups').click()
    await expect(databases).toBeVisible()

    const inside = page.getByRole('group', { name: 'Graph controls' })
    const zoomIn = inside.getByRole('button', { name: 'Zoom in' })
    // The limit of the camera switches the button off.
    await expect(async () => {
      await zoomIn.click({ timeout: 500 }).catch(() => {})
      await expect(zoomIn).toBeDisabled({ timeout: 100 })
    }).toPass()
    await inside.getByRole('button', { name: 'Show whole graph' }).click()
    await expect(zoomIn).toBeEnabled()
    await expect(
      page.getByRole('group', { name: 'Service overview', exact: true })
    ).toHaveCount(1)
    await button('Go to Web').click()

    const outside = page.getByRole('group', { name: 'Zoom the org chart' })
    await expect(outside.getByRole('button')).toHaveCount(3)
    const ben = button('Ben')
    await ben.scrollIntoViewIfNeeded()
    // Wait until the first arrangement has settled.
    let before = await ben.boundingBox()
    await expect(async () => {
      const now = await ben.boundingBox()
      const same = now?.x === before?.x && now?.y === before?.y
      before = now
      expect(same).toBe(true)
    }).toPass()
    await ben.click()
    await expect(ben).toHaveText('+5')
    await expect(closedTeams).toHaveText('Emil, Ben')
    await expect(ben).toBeFocused()
    // The other branch closes the gap, and the pressed node stays in place.
    const after = (await ben.boundingBox())!
    expect(
      Math.abs(after.x + after.width / 2 - before!.x - before!.width / 2)
    ).toBeLessThan(2)
    expect(Math.abs(after.y - before!.y)).toBeLessThan(2)
    await page.keyboard.press('Enter')
    await expect(closedTeams).toHaveText('Emil')

    // Two teams, one of them closed, and nothing to press.
    const fixed = page.getByRole('region', { name: 'Fixed org chart' })
    await expect(fixed.locator('canvas').first()).toBeVisible()
    await expect(fixed.locator('[aria-expanded]')).toHaveCount(0)
    await expect(
      page.getByRole('group', { name: 'Fixed chart overview', exact: true })
    ).toBeVisible()
    expect(errors).toEqual([])
  })
