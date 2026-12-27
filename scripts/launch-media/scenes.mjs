/* global CanvasRenderingContext2D, document, navigator, scrollTo, scrollY, window -- inside the page */
/**
 * What the video shows. Every scene uses a real page of the site, with a real
 * pointer and keyboard. Positions come from the page itself, so small changes
 * to the design or the sample data do not break a scene.
 */

/** Remembers where a page draws texts and circles on its canvases. */
function rememberDrawings() {
  const drawings = new Map()
  const of = (canvas) => {
    if (!drawings.has(canvas))
      drawings.set(canvas, { texts: new Map(), circles: [] })
    return drawings.get(canvas)
  }
  const place = (context, x, y) => {
    const { width } = context.canvas.getBoundingClientRect()
    const scale = width / context.canvas.width
    const point = context.getTransform().transformPoint({ x, y })
    return { x: point.x * scale, y: point.y * scale, scale }
  }
  const { fillText, clearRect, arc } = CanvasRenderingContext2D.prototype
  Object.assign(CanvasRenderingContext2D.prototype, {
    fillText(text, x, y, ...rest) {
      if (this.canvas.isConnected)
        of(this.canvas).texts.set(text, place(this, x, y))
      return fillText.call(this, text, x, y, ...rest)
    },
    arc(x, y, radius, ...rest) {
      if (this.canvas.isConnected) {
        const point = place(this, x, y)
        const size = radius * this.getTransform().a * point.scale
        if (size > 12) of(this.canvas).circles.push(point)
      }
      return arc.call(this, x, y, radius, ...rest)
    },
    clearRect(...area) {
      drawings.delete(this.canvas)
      return clearRect.apply(this, area)
    }
  })
  /** The place of a text, or of the round node that it belongs to. */
  window.findDrawn = (text, node) => {
    for (const [canvas, { texts, circles }] of drawings) {
      let point = texts.get(text)
      if (!point) continue
      const distance = ({ x, y }) => Math.hypot(x - point.x, y - point.y)
      if (node)
        point = circles.reduce((a, b) => (distance(b) < distance(a) ? b : a))
      const { left, top } = canvas.getBoundingClientRect()
      return [left + point.x, top + point.y]
    }
    const known = [...drawings.values()].flatMap(({ texts }) => [
      ...texts.keys()
    ])
    throw new Error(`"${text}" is not on a canvas. Found: ${known.join(', ')}`)
  }
}
const textAt = (page, text) =>
  page.evaluate((value) => window.findDrawn(value, false), text)
const nodeAt = (page, text) =>
  page.evaluate((value) => window.findDrawn(value, true), text)

/** Puts an app at the top of the window, without the site's own bar. */
const toTop = (locator) =>
  locator.evaluate((element) =>
    scrollTo(0, element.getBoundingClientRect().top + scrollY)
  )

const shopMap = {
  name: 'shop-map',
  path: '/index.html',
  viewport: { width: 1000, height: 489 },
  scale: 2.6,
  async prepare({ page }) {
    await page.locator('#hero-tour').click()
    // The start page's graph alone. It fits itself into the room it gets.
    await page.locator('#hero-graph').evaluate((element) => {
      Object.assign(element.style, {
        position: 'fixed',
        inset: '0',
        zIndex: '1000',
        width: '1000px',
        height: '489px',
        background: '#f8faff'
      })
      document.body.append(element)
    })
    await page.waitForTimeout(800)
  },
  async play(film) {
    const { page } = film
    film.camera({ x: 0, y: 0, width: 1000 })
    film.caption('Point at a service. See its calls.')
    const orders = await nodeAt(page, 'Orders')
    const api = await nodeAt(page, 'API')
    // The map reacts to every service on the way, so keep to empty places.
    await film.showCursor(orders[0] + 190, orders[1] - 30)
    await film.wait(1.2)
    film.picture('shop-map', { x: 0, y: 0, width: 1000 })
    await film.moveTo(...orders, 0.7)
    await film.wait(1.5)
    await film.moveTo(...api, 0.9)
    await film.wait(0.8)
    await film.moveTo(api[0] + 50, api[1] + 75, 0.6)
    film.hideCursor()
    await film.wait(1.3)
  }
}

const stableUpdate = {
  name: 'stable-update',
  path: '/blog/demos/stable-update/index.html',
  viewport: { width: 860, height: 440 },
  scale: 2.2,
  async play(film) {
    const { page } = film
    const add = page.getByRole('button', { name: 'Add Fraud and Ledger' })
    film.camera({ x: 0, y: 8, width: 860 })
    film.caption('Add nodes. Keep the map still.')
    await film.showCursor(300, 130)
    await film.wait(0.9)
    await film.moveTo(...(await film.at(add, 0.6, 0.6)), 0.7)
    await film.wait(0.15)
    await film.click()
    await film.moveTo(330, 42, 0.6)
    film.hideCursor()
    await film.wait(3)
  }
}

const serviceMap = {
  name: 'service-map',
  path: '/react/service-map/index.html',
  viewport: { width: 1300, height: 640 },
  scale: 2.6,
  async prepare({ page }) {
    await toTop(page.locator('.app'))
    // Zoom in like a visitor would, until the card names are easy to read.
    const middle = await textAt(page, 'checkout')
    await page.mouse.move(...middle)
    const columnWidth = async () =>
      (await textAt(page, 'payment'))[0] - (await textAt(page, 'checkout'))[0]
    for (let i = 0; i < 60 && (await columnWidth()) < 182; i++) {
      await page.mouse.wheel(0, -20)
      await page.waitForTimeout(60)
    }
    // Then pull the map until the gateway is at the left edge.
    const map = await page.locator('.map').boundingBox()
    const [x, y] = await textAt(page, 'auth')
    const empty = [map.x + 24, map.y + map.height - 24]
    const goal = [map.x + 275, map.y + 30]
    await page.mouse.move(...empty)
    await page.mouse.down()
    await page.mouse.move(empty[0] + goal[0] - x, empty[1] + goal[1] - y, {
      steps: 8
    })
    await page.mouse.up()
    await page.locator('h1').first().click()
    await page.waitForTimeout(300)
  },
  async play(film) {
    const { page } = film
    const toolbar = await page.locator('.toolbar').boundingBox()
    film.camera({ x: 0, y: toolbar.y, width: 810 })
    film.caption('See which connection fills up first.')
    const load = page
      .locator('.toolbar .tabs label')
      .filter({ hasText: 'Load' })
    await film.showCursor(260, toolbar.y + 150)
    await film.wait(0.7)
    await film.moveTo(...(await film.at(load, 0.5, 0.6)), 0.7)
    await film.click()
    await film.wait(0.5)
    const range = page.locator('.toolbar input[type=range]')
    const thumb = (percent) =>
      film.at(range, 0.0135 + (percent / 300) * 0.973, 0.55)
    await film.moveTo(...(await thumb(100)), 0.7)
    await film.press()
    await film.moveTo(...(await thumb(145)), 1.6)
    await film.release()
    const [x, y] = await textAt(page, 'cards.example')
    film.picture('service-map', { x: 0, y: toolbar.y, width: 810 })
    const checkout = await textAt(page, 'checkout')
    film.picture('social-card', { x: checkout[0] - 60, y: y - 166, width: 580 })
    film.camera({ x: x - 265, y: y - 98, width: 400 }, 1.3)
    await film.wait(0.2)
    film.hideCursor()
    await film.wait(2.4)
  }
}

const knowledgeGraph = {
  name: 'knowledge-graph',
  path: '/react/knowledge-graph/index.html',
  viewport: { width: 1180, height: 712 },
  scale: 2.6,
  async prepare({ page }) {
    await toTop(page.locator('.app'))
    await page.waitForTimeout(1500)
  },
  async play(film) {
    const { page } = film
    const surface = await page.locator('.graph-surface').boundingBox()
    const width = surface.width - 6
    const left = surface.x + 3
    const person = await nodeAt(page, 'Yuki Abernathy')
    film.camera({ x: left, y: person[1] - 150, width })
    film.caption('Explore from any node.')
    await film.showCursor(person[0] + 170, person[1] + 90)
    await film.wait(0.7)
    await film.moveTo(...person, 0.7)
    await film.click({ clickCount: 1 })
    await film.click({ clickCount: 2 })
    film.camera({ x: left, y: surface.y + 118, width }, 1)
    await film.moveTo(person[0] + 150, person[1] - 60, 0.6)
    await film.wait(1.2)

    film.caption('Find how two things connect.')
    const topic = await nodeAt(page, 'Night cooling')
    // The menu opens to the right, over the panel next to the graph.
    film.camera({ x: left + 160, y: surface.y + 160, width }, 0.9)
    await film.moveTo(...topic, 0.8)
    await film.click({ button: 'right' })
    await film.wait(0.3)
    const item = page.getByRole('menuitem', { name: 'Find a path from here' })
    await film.moveTo(...(await film.at(item, 0.6)), 0.5)
    await film.click()
    await film.wait(0.2)
    const institute = await nodeAt(page, 'Linden Street')
    film.camera({ x: left, y: surface.y + 118, width }, 0.9)
    await film.moveTo(...institute, 1)
    await film.click()
    await film.moveTo(institute[0] + 90, institute[1] + 50, 0.5)
    film.hideCursor()
    await film.wait(2.2)
  }
}

const agentReplay = {
  name: 'agent-replay',
  path: '/react/agent-replay/index.html',
  viewport: { width: 1200, height: 587 },
  scale: 2.4,
  async prepare({ page }) {
    await page.locator('.app').evaluate((element) => {
      element.style.height = '100vh'
    })
    await toTop(page.locator('.app'))
    await page.getByRole('button', { name: 'Pause' }).click()
    await page.waitForTimeout(500)
  },
  async play(film) {
    const { page } = film
    film.camera({ x: 0, y: 0, width: 1200 })
    film.caption('Replay a run, step by step.')
    const range = page.locator('input[type=range]').first()
    const thumb = (share) => film.at(range, 0.01 + share * 0.98)
    const value = await range.evaluate(
      ({ value, min, max }) => (value - min) / (max - min)
    )
    const start = await thumb(value)
    await film.showCursor(start[0] + 120, start[1] - 110)
    await film.wait(0.5)
    await film.moveTo(...start, 0.6)
    await film.press()
    await film.moveTo(...(await thumb(0.45)), 2.6)
    await film.moveTo(...(await thumb(1)), 2.6)
    await film.release()
    film.hideCursor()
    await film.wait(0.5)
    const graph = await page.locator('.graph').boundingBox()
    film.camera({ x: 0, y: graph.y + 15, width: graph.width }, 1)
    await film.wait(2.6)
  }
}

const list = `Web shop -> API
Mobile app -> API
API -> Catalog
API -> Cart
Cart -> Orders
Cart -> Payments
`
const playground = {
  name: 'playground',
  path: '/playground/index.html',
  viewport: { width: 880, height: 470 },
  scale: 2.6,
  async prepare({ page }) {
    await toTop(page.locator('.app'))
    await page.locator('.top .title').fill('Web shop')
    await page.locator('.editor textarea').fill('Web shop -> API\n')
    await page.waitForTimeout(600)
    await page.evaluate((text) => navigator.clipboard.writeText(text), list)
  },
  async play(film) {
    const { page } = film
    const editor = page.locator('.editor textarea')
    film.camera({ x: 0, y: 0, width: 880 })
    film.caption('Paste a list. Get a graph.')
    await film.showCursor(430, 300)
    await film.wait(0.6)
    await film.moveTo(...(await film.at(editor, 0.8, 0.8)), 0.6)
    await film.click()
    await page.keyboard.press('Control+A')
    await film.wait(0.4)
    await page.keyboard.press('Control+V')
    await film.wait(1.3)
    for (const letter of 'Orders -> Shipping') {
      await page.keyboard.type(letter)
      await film.wait(0.05)
    }
    await film.wait(1)
    film.caption('Take the code with you.')
    await film.moveTo(
      ...(await film.at(page.getByRole('tab', { name: 'Code' })))
    )
    await film.click()
    await film.wait(0.5)
    const copy = page.getByRole('button', { name: /copy/i }).nth(1)
    await film.moveTo(...(await film.at(copy, 0.5, 0.6)))
    await film.click()
    await film.wait(1.6)
  }
}

export const scenes = [
  shopMap,
  stableUpdate,
  serviceMap,
  knowledgeGraph,
  agentReplay,
  playground
]
export { rememberDrawings }
