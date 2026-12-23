/* global document -- inside the page */
/**
 * Films one scene of a real page, frame by frame.
 *
 * The page's clock is stopped and moved by one frame at a time, so the result
 * does not depend on how fast this machine is. Frames are plain screenshots of
 * the page. Cursor, camera and captions are only noted down here and drawn by
 * stage.html, which keeps them sharp and lets them change without new filming.
 */
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { URL } from 'node:url'
import { rememberDrawings } from './scenes.mjs'

export const FPS = 30
/** The window of stage.html, 1800 by 880. */
const WINDOW_SHAPE = 1800 / 880

const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const mix = (a, b, t) => a + (b - a) * t

export async function film(browser, scene, { site, folder }) {
  await rm(folder, { recursive: true, force: true })
  await mkdir(folder, { recursive: true })
  const context = await browser.newContext({
    viewport: scene.viewport,
    deviceScaleFactor: scene.scale,
    colorScheme: 'light',
    reducedMotion: 'no-preference'
  })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await context.addInitScript(rememberDrawings)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.clock.install({ time: new Date('2026-01-15T10:00:00Z') })
  await page.goto(new URL(scene.path, site).href)
  await page.waitForLoadState('networkidle')

  const frames = []
  const cursor = { x: 0, y: 0, down: false, shown: false }
  let camera = { x: 0, y: 0, ...scene.viewport }
  let cameraMove = null
  let caption = ''
  let click = null
  let elapsed = 0
  const pictures = {}

  /** Moves the page's clock, and its CSS animations with it. */
  async function advance(milliseconds) {
    await page.clock.runFor(milliseconds)
    await page.evaluate((ms) => {
      for (const animation of document.getAnimations()) {
        if (animation.playState === 'running') animation.pause()
        const end = animation.effect?.getComputedTiming().endTime
        const next = Number(animation.currentTime ?? 0) + ms
        if (typeof end === 'number' && next >= end) animation.finish()
        else animation.currentTime = next
      }
    }, milliseconds)
  }

  async function frame() {
    // 33, 33 and 34 ms, so 30 frames are exactly one second.
    const now = Math.round(((frames.length + 1) * 1000) / FPS)
    await advance(now - elapsed)
    elapsed = now
    if (cameraMove) {
      const { from, to, start, count } = cameraMove
      const t = smooth(Math.min(1, (frames.length + 1 - start) / count))
      camera = Object.fromEntries(
        ['x', 'y', 'width', 'height'].map((key) => [
          key,
          mix(from[key], to[key], t)
        ])
      )
      if (t === 1) cameraMove = null
    }
    const file = `${String(frames.length).padStart(4, '0')}.jpg`
    await page.screenshot({
      path: join(folder, file),
      type: 'jpeg',
      quality: 95,
      caret: 'initial'
    })
    frames.push({
      file,
      cursor: { ...cursor },
      camera: { ...camera },
      caption,
      click: click && { ...click, age: (frames.length - click.at) / FPS }
    })
  }

  const film = {
    page,
    /** Films for this many seconds without touching anything. */
    async wait(seconds) {
      for (let i = Math.round(seconds * FPS); i > 0; i--) await frame()
    },
    /** Films until something is true. Workers answer in real time. */
    async until(check, seconds = 4) {
      for (let i = seconds * FPS; i > 0; i--) {
        if (await check()) return
        await frame()
      }
      throw new Error(`${scene.name}: waited too long for ${check}`)
    },
    /** Lets the page run without filming, for the setup of a scene. */
    async skip(seconds) {
      for (let i = Math.round(seconds * 10); i > 0; i--) {
        await advance(100)
        await page.screenshot({ type: 'jpeg', quality: 10 })
      }
    },
    /** Keeps the latest frame for a picture with its own part of the page. */
    picture(name, part) {
      pictures[name] = { index: frames.length - 1, camera: part }
    },
    caption(text) {
      caption = text
    },
    /**
     * Shows this part of the page. Its height follows from the width. With a
     * duration, the move runs while the next actions are filmed.
     */
    camera({ x, y, width }, seconds = 0) {
      const height = width / WINDOW_SHAPE
      const to = {
        x: Math.max(0, Math.min(x, scene.viewport.width - width)),
        y: Math.max(0, Math.min(y, scene.viewport.height - height)),
        width,
        height
      }
      if (seconds === 0) camera = to
      else
        cameraMove = {
          from: { ...camera },
          to,
          start: frames.length,
          count: Math.round(seconds * FPS)
        }
    },
    showCursor(x, y) {
      Object.assign(cursor, { x, y, shown: true })
      return page.mouse.move(x, y)
    },
    hideCursor() {
      cursor.shown = false
    },
    async moveTo(x, y, seconds) {
      const from = { ...cursor }
      const distance = Math.hypot(x - from.x, y - from.y)
      const length = seconds ?? Math.min(1, 0.35 + distance / 900)
      const count = Math.round(length * FPS)
      for (let i = 1; i <= count; i++) {
        const t = smooth(i / count)
        cursor.x = mix(from.x, x, t)
        cursor.y = mix(from.y, y, t)
        await page.mouse.move(cursor.x, cursor.y)
        await frame()
      }
    },
    async click(options = {}) {
      click = { x: cursor.x, y: cursor.y, at: frames.length }
      cursor.down = true
      await page.mouse.down(options)
      await frame()
      await frame()
      cursor.down = false
      await page.mouse.up(options)
      await frame()
    },
    async press() {
      click = { x: cursor.x, y: cursor.y, at: frames.length }
      cursor.down = true
      await page.mouse.down()
      await frame()
    },
    async release() {
      cursor.down = false
      await page.mouse.up()
      await frame()
    },
    /** Middle of an element, or the point at these shares of its size. */
    async at(locator, horizontal = 0.5, vertical = 0.5) {
      const box = await locator.boundingBox()
      return [box.x + box.width * horizontal, box.y + box.height * vertical]
    }
  }

  await scene.prepare?.(film)
  const now = await page.evaluate(() => Date.now())
  await page.clock.pauseAt(now + 200)
  await scene.play(film)
  if (errors.length) throw new Error(`${scene.name}: ${errors.join('; ')}`)
  await writeFile(
    join(folder, 'scene.json'),
    JSON.stringify({
      name: scene.name,
      viewport: scene.viewport,
      pictures,
      frames
    })
  )
  await context.close()
  return frames.length
}
