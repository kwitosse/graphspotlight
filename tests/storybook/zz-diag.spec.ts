import { test } from '@playwright/test'

const say = (...x: unknown[]) => console.log('DIAG', ...x)
for (const mode of ['plain', 'capture', 'release', 'late'] as const)
  for (const second of ['native', 'prevented'] as const)
    test(`diag ${mode} ${second}`, async ({ page }) => {
      await page.route('**/plain', (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<body><div id=g style="width:300px;height:200px;background:#ccc"><canvas width=300 height=200></canvas></div><button id=b>Go</button>'
        })
      )
      await page.goto('/plain')
      await page.evaluate(
        ([mode]) => {
          const w = window as unknown as { L: string[]; prevent: boolean }
          w.L = []
          w.prevent = false
          const g = document.querySelector('#g')!
          g.addEventListener('pointerdown', (e) => {
            if (mode === 'capture' || mode === 'release')
              g.setPointerCapture((e as PointerEvent).pointerId)
          })
          g.addEventListener('contextmenu', (e) => {
            if (w.prevent) e.preventDefault()
            if (mode === 'release') setTimeout(() => g.releasePointerCapture(1))
          })
          for (const t of [
            'pointerdown',
            'pointermove',
            'pointerup',
            'mousedown',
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
                  (e.defaultPrevented ? 'P' : '') +
                  (e.target as Element).tagName
              )
            )
        },
        [mode]
      )
      const log = () =>
        page.evaluate(() =>
          (window as unknown as { L: string[] }).L.splice(0).join(' ')
        )
      await page.mouse.click(100, 100, { button: 'right' })
      const first = await log()
      let middle = ''
      if (second === 'prevented') {
        await page.evaluate(
          () => ((window as unknown as { prevent: boolean }).prevent = true)
        )
        await page.mouse.click(120, 100, { button: 'right' })
        middle = await log()
      }
      if (mode === 'late') await page.keyboard.press('Escape')
      await page.locator('#b').click()
      say(mode, second, '|', first, '|', middle, '| BUTTON', await log())
    })
