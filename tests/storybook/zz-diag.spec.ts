import { test, type Page } from '@playwright/test'

const G = 'data:'
async function pics(page: Page, sel: string) {
  return page
    .locator(sel)
    .first()
    .evaluate((c) => (c as HTMLCanvasElement).toDataURL())
}
async function settle(page: Page, sel: string) {
  let last = ''
  for (let i = 0; i < 40; i++) {
    const next = await pics(page, sel)
    if (next === last) return next
    last = next
    await page.waitForTimeout(200)
  }
  return last + G
}
const diff = (page: Page, a: string, b: string) =>
  page.evaluate(
    async ([a, b]) => {
      if (a === b) return 'same'
      const read = async (u: string) => {
        const i = new Image()
        i.src = u
        await i.decode()
        const c = document.createElement('canvas')
        c.width = i.width
        c.height = i.height
        const x = c.getContext('2d')!
        x.drawImage(i, 0, 0)
        return x.getImageData(0, 0, c.width, c.height)
      }
      const [p, q] = [await read(a!), await read(b!)]
      let n = 0,
        max = 0,
        x0 = 1e9,
        y0 = 1e9,
        x1 = 0,
        y1 = 0,
        first = ''
      for (let i = 0; i < p.data.length; i += 4) {
        const d = Math.max(
          ...[0, 1, 2, 3].map((k) => Math.abs(p.data[i + k]! - q.data[i + k]!))
        )
        if (!d) continue
        const x = (i / 4) % p.width,
          y = Math.floor(i / 4 / p.width)
        if (!first)
          first =
            [...p.data.slice(i, i + 4)] + ' > ' + [...q.data.slice(i, i + 4)]
        n++
        max = Math.max(max, d)
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
      }
      return `${p.width}x${p.height}/${q.width}x${q.height} n=${n} max=${max} box=${[x0, y0, x1, y1]} first=${first}`
    },
    [a, b]
  )
const say = (...x: unknown[]) => console.log('DIAG', ...x)

for (let run = 0; run < 3; run++) {
  test('diag spatial ' + run, async ({ page }) => {
    await page.goto(
      '/storybook/iframe.html?id=spatial-node-navigation--explore-by-position&viewMode=story'
    )
    const S = '[aria-label="Service graph"] canvas'
    await page.getByRole('button', { name: 'Spatial navigation' }).focus()
    await page.keyboard.press('Enter')
    const a = await settle(page, S)
    await page.waitForTimeout(1500)
    const a2 = await pics(page, S)
    for (const k of [
      'Up',
      'Down',
      'Left',
      'Right',
      'Down',
      'Up',
      'Right',
      'Left'
    ])
      await page.keyboard.press('Arrow' + k)
    const b = await settle(page, S)
    await page.waitForTimeout(1500)
    const b2 = await pics(page, S)
    say(
      'spatial',
      run,
      'a-a2',
      await diff(page, a, a2),
      '| b-b2',
      await diff(page, b, b2),
      '| a2-b2',
      await diff(page, a2, b2)
    )
  })
  test('diag legend ' + run, async ({ page }) => {
    await page.goto(
      '/storybook/iframe.html?id=react-building-blocks--legend&viewMode=story'
    )
    const S = '[aria-label="Services"] canvas'
    const database = page.getByRole('button', { name: 'Database', exact: true })
    await database.waitFor()
    const a = await settle(page, S)
    await page.waitForTimeout(1500)
    const a2 = await pics(page, S)
    await database.click()
    await page.mouse.move(0, 0)
    await page.waitForTimeout(800)
    await database.click()
    await page.mouse.move(0, 0)
    await database.blur()
    await page.waitForTimeout(800)
    const b = await settle(page, S)
    say(
      'legend',
      run,
      'a-a2',
      await diff(page, a, a2),
      '| a2-b',
      await diff(page, a2, b)
    )
  })
  test('diag hover ' + run, async ({ page }) => {
    await page.goto(
      '/storybook/iframe.html?id=hover-and-wheel--hover-adapter&viewMode=story'
    )
    const S = '[aria-label="Service graph"] canvas'
    await page.locator(S).first().waitFor()
    const a = await settle(page, S)
    await page.waitForTimeout(1500)
    const a2 = await pics(page, S)
    await page.getByLabel('Dark background').check()
    await page.waitForTimeout(600)
    await page.getByLabel('Dark background').uncheck()
    await page.waitForTimeout(600)
    const b = await settle(page, S)
    say(
      'hover',
      run,
      'a-a2',
      await diff(page, a, a2),
      '| a2-b',
      await diff(page, a2, b)
    )
  })
}
test('diag tables', async ({ page }) => {
  const files: string[] = []
  page.on('download', (file) => files.push(file.suggestedFilename()))
  await page.goto('/storybook/')
  for (const wait of [-1, 0, 50, 300]) {
    files.length = 0
    await page.evaluate(async (wait) => {
      for (const name of ['a', 'b']) {
        const link = document.createElement('a')
        link.href = 'data:text/csv;charset=utf-8,' + name
        link.download = name + '.csv'
        link.click()
        if (wait >= 0) await new Promise((r) => setTimeout(r, wait))
      }
    }, wait)
    await page.waitForTimeout(1500)
    say('tables data', wait, files.join())
    files.length = 0
    await page.evaluate(async (wait) => {
      for (const name of ['a', 'b']) {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([name], { type: 'text/csv' }))
        link.download = name + '.csv'
        link.click()
        if (wait >= 0) await new Promise((r) => setTimeout(r, wait))
      }
    }, wait)
    await page.waitForTimeout(1500)
    say('tables blob', wait, files.join())
  }
})
test('diag dom', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=dom-source-ownership--handle-refresh&viewMode=story'
  )
  await page.getByRole('button', { name: 'Use native menu timing' }).click()
  await page.getByRole('button', { name: 'Read input settings' }).click()
  const data = async () =>
    JSON.parse((await page.getByRole('status').textContent()) ?? '{}')
  const t = (await data()).screenPoint
  const b = (await page
    .getByRole('region', { name: 'DOM input ownership graph' })
    .boundingBox())!
  await page.evaluate(() => {
    const w = window as unknown as { L: string[] }
    w.L = []
    for (const t of [
      'pointerdown',
      'pointermove',
      'pointerup',
      'mouseup',
      'click',
      'contextmenu',
      'lostpointercapture',
      'gotpointercapture'
    ])
      addEventListener(t, (e) =>
        w.L.push(
          t +
            ':' +
            (e as MouseEvent).button +
            '/' +
            (e as MouseEvent).buttons +
            (e.defaultPrevented ? 'P' : '') +
            (e.target as Element).tagName
        )
      )
  })
  const log = () =>
    page.evaluate(() =>
      (window as unknown as { L: string[] }).L.splice(0).join(' ')
    )
  const toggle = async (n: string) => {
    await page
      .getByRole('button', { name: 'Toggle edge paint' })
      .click({ timeout: 5000 })
      .catch((e) => say('click', String(e).slice(0, 200)))
    await page.waitForTimeout(500)
    say('dom', n, (await data()).edgeAnchorStatus, await log())
  }
  await page.mouse.click(b.x + t.x, b.y + t.y, { button: 'right' })
  say('dom node', await log())
  await toggle('after node')
  await toggle('after node')
  await page.mouse.click(b.x + b.width / 2, b.y + b.height - 45, {
    button: 'right'
  })
  say('dom background', await log())
  await toggle('after background')
  await toggle('after background')
  await page.mouse.click(b.x + b.width / 2, b.y + b.height - 45, {
    button: 'right'
  })
  await page.mouse.click(b.x + t.x, b.y + t.y, { button: 'right' })
  say('dom both', await log())
  await toggle('after both')
  await toggle('after both')
})
test.describe('diag tap', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 664 } })
  test('diag tap', async ({ page }) => {
    await page.goto(
      '/storybook/iframe.html?id=react-building-blocks--explore&viewMode=story'
    )
    await page.evaluate(() => {
      const w = window as unknown as { L: string[] }
      w.L = []
      for (const t of [
        'pointerdown',
        'pointerup',
        'pointercancel',
        'touchstart',
        'touchend',
        'mousedown',
        'mouseup',
        'click',
        'blur'
      ])
        addEventListener(
          t,
          (e) =>
            w.L.push(
              t +
                (e.defaultPrevented ? 'P' : '') +
                (e.target as Element).tagName
            ),
          true
        )
    })
    const log = () =>
      page.evaluate(() =>
        (window as unknown as { L: string[] }).L.splice(0).join(' ')
      )
    const search = page.getByRole('combobox', { name: 'Search' })
    await search.fill('orders')
    await log()
    await page.getByRole('search').getByRole('option').first().tap()
    await page.waitForTimeout(1000)
    say(
      'tap option',
      await log(),
      await page.getByRole('region', { name: 'Orders', exact: true }).count()
    )
    await page.evaluate(() =>
      document.addEventListener('pointerdown', (e) => e.stopPropagation(), true)
    )
    await search.fill('')
    await search.fill('orders')
    await log()
    await page.getByRole('search').getByRole('option').first().tap()
    await page.waitForTimeout(1000)
    say(
      'tap without pointerdown handler',
      await page.getByRole('region', { name: 'Orders', exact: true }).count(),
      await page.getByRole('combobox', { name: 'Search' }).inputValue()
    )
  })
})
