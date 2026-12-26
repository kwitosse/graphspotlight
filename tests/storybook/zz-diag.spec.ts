import { test } from '@playwright/test'

const say = (...x: unknown[]) => console.log('DIAG', ...x)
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
    const rel = Element.prototype.releasePointerCapture
    Element.prototype.releasePointerCapture = function (id) {
      w.L.push('RELEASE')
      rel.call(this, id)
    }
    const set = Element.prototype.setPointerCapture
    Element.prototype.setPointerCapture = function (id) {
      w.L.push('SET')
      set.call(this, id)
    }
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
