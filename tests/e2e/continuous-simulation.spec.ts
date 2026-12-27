import { expect, test } from '@playwright/test'

for (const worker of [false, true])
  test(`${worker ? 'Worker' : 'CPU'} simulation paints pickable preview, freezes, exports PNG, and commits once`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize({ width: 1280, height: 1100 })
    await page.goto('/vanilla/force-layout/')
    const surface = page.locator('#graph')
    await expect(surface).toHaveAttribute('data-source-version', /\d+/)
    const version = Number(await surface.getAttribute('data-source-version'))
    await page
      .getByRole('button', {
        name: worker ? 'Start simulation in a worker' : 'Start simulation',
        exact: true
      })
      .click()
    await expect
      .poll(async () =>
        Number(await surface.getAttribute('data-simulation-tick'))
      )
      .toBeGreaterThan(4)
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    await expect(surface).toHaveAttribute('data-simulation', 'paused')
    const tick = await surface.getAttribute('data-simulation-tick')
    await page.waitForTimeout(120)
    await expect(surface).toHaveAttribute('data-simulation-tick', tick!)
    await expect(surface).toHaveAttribute(
      'data-source-version',
      String(version)
    )
    // Find a real connected component of the blue fill; a source-coordinate lookup
    // would miss a moving node and would not establish intermediate paint parity.
    const painted = await surface.evaluate((element) => {
      const canvas = element.querySelector('canvas')!,
        context = canvas.getContext('2d')!,
        width = canvas.width,
        height = canvas.height
      const pixels = context.getImageData(0, 0, width, height).data
      const visited = new Uint8Array(width * height)
      const components: { x: number; y: number; count: number }[] = []
      const blue = (i: number) =>
        pixels[i * 4] === 37 &&
        pixels[i * 4 + 1] === 99 &&
        pixels[i * 4 + 2] === 235
      for (let start = 0; start < width * height; start++) {
        if (visited[start] || !blue(start)) continue
        const queue = [start]
        visited[start] = 1
        let x = 0,
          y = 0
        for (let index = 0; index < queue.length; index++) {
          const p = queue[index],
            px = p % width,
            py = Math.floor(p / width)
          x += px
          y += py
          for (const next of [
            px > 0 ? p - 1 : -1,
            px + 1 < width ? p + 1 : -1,
            p - width,
            p + width
          ])
            if (
              next >= 0 &&
              next < visited.length &&
              !visited[next] &&
              blue(next)
            ) {
              visited[next] = 1
              queue.push(next)
            }
        }
        if (queue.length > 50)
          components.push({
            x: x / queue.length,
            y: y / queue.length,
            count: queue.length
          })
      }
      const component = components.sort((a, b) => b.count - a.count)[0]
      if (!component) throw new Error('No actual blue node fill was painted.')
      const ratio = canvas.width / canvas.clientWidth,
        box = canvas.getBoundingClientRect()
      return {
        x: box.left + component.x / ratio,
        y: box.top + component.y / ratio,
        canvasX: component.x,
        canvasY: component.y
      }
    })
    await page.mouse.click(painted.x, painted.y)
    await expect(surface).toHaveAttribute('data-picked', /.+/)
    const picked = JSON.parse(
      (await surface.getAttribute('data-picked-position'))!
    )
    const pickedId = await surface.getAttribute('data-picked')
    const canonical = JSON.parse(
      (await surface.getAttribute('data-canonical'))!
    ).find((node: { id: string }) => node.id === pickedId)
    expect(
      Math.hypot(
        picked.x - canonical.canonical.x,
        picked.y - canonical.canonical.y
      )
    ).toBeGreaterThan(0.1)
    const exported = await surface.evaluate(async (element, point) => {
      const surface = element as HTMLElement
      surface.dispatchEvent(new Event('simulation-export'))
      const image = new Image()
      image.src = surface.dataset.previewPng!
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const pixel = [
        ...context.getImageData(
          Math.floor(point.canvasX),
          Math.floor(point.canvasY),
          1,
          1
        ).data
      ]
      const live = [
        ...surface
          .querySelector('canvas')!
          .getContext('2d')!
          .getImageData(
            Math.floor(point.canvasX),
            Math.floor(point.canvasY),
            1,
            1
          ).data
      ]
      return {
        width: image.naturalWidth,
        height: image.naturalHeight,
        pixel,
        live
      }
    }, painted)
    expect(exported.width).toBeGreaterThan(0)
    // WebKit can round one channel differently in the file.
    for (const [index, value] of exported.pixel.entries())
      expect(Math.abs(value - exported.live[index]!)).toBeLessThanOrEqual(1)
    await page.getByRole('button', { name: 'Step', exact: true }).click()
    await expect
      .poll(async () =>
        Number(await surface.getAttribute('data-simulation-tick'))
      )
      .toBeGreaterThan(Number(tick))
    await page
      .getByRole('button', { name: 'Stop and keep positions', exact: true })
      .click()
    await expect(surface).toHaveAttribute('data-committed', 'true')
    await expect(surface).toHaveAttribute(
      'data-source-version',
      String(version + 1)
    )
    const after = await surface.getAttribute('data-canonical')
    await page
      .getByRole('button', { name: 'Start simulation', exact: true })
      .click()
    await expect
      .poll(async () =>
        Number(await surface.getAttribute('data-simulation-tick'))
      )
      .toBeGreaterThan(2)
    await page
      .getByRole('button', { name: 'Cancel preview', exact: true })
      .click()
    await expect(surface).toHaveAttribute('data-committed', 'false')
    await expect(surface).toHaveAttribute('data-canonical', after!)
    expect(errors).toEqual([])
  })
