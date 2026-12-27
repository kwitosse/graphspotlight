/* global window -- inside the page */
/**
 * Films the launch video and its pictures from a running copy of the site.
 *
 *   node scripts/launch-media/record.mjs <site URL> <output folder>
 *
 * Add --scene <name> to film one scene again and keep the others, or
 * --compose-only to keep all of them and only draw the result again.
 * --browser <path> uses another Chromium than the one Playwright installs.
 * See README.md next to this file.
 */
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { access, copyFile, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import console from 'node:console'
import { pathToFileURL, URL } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from '@playwright/test'
import { film, FPS } from './recorder.mjs'
import { scenes } from './scenes.mjs'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    scene: { type: 'string', multiple: true },
    'compose-only': { type: 'boolean' },
    browser: { type: 'string' }
  }
})
const [site, target] = positionals
if (!site || !target)
  throw new Error(
    'Usage: node scripts/launch-media/record.mjs <site URL> <output folder>'
  )
const output = resolve(target)
const work = join(tmpdir(), 'graphspotlight-launch-media')
await mkdir(output, { recursive: true })
await mkdir(join(work, 'done'), { recursive: true })

const browser = await chromium.launch({
  executablePath: values.browser
})
try {
  for (const scene of scenes) {
    const folder = join(work, scene.name)
    const wanted =
      !values['compose-only'] &&
      (!values.scene || values.scene.includes(scene.name))
    if (!wanted) {
      await access(join(folder, 'scene.json'))
      continue
    }
    const count = await film(browser, scene, { site, folder })
    console.log(`${scene.name}: ${(count / FPS).toFixed(1)} s`)
  }
  await compose()
} finally {
  await browser.close()
}

async function compose() {
  const parts = await Promise.all(
    scenes.map(async ({ name }) =>
      JSON.parse(await readFile(join(work, name, 'scene.json'), 'utf8'))
    )
  )
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 }
  })
  await page.goto(new URL('stage.html', import.meta.url).href)
  const show = (state) => page.evaluate((value) => window.show(value), state)

  const viewOf = (part, index) => {
    const frame = part.frames[index]
    return {
      ...frame,
      viewport: part.viewport,
      url: pathToFileURL(join(work, part.name, frame.file)).href
    }
  }
  const fade = Math.round(0.4 * FPS)
  const endLength = Math.round(3 * FPS)

  // Every scene starts while the one before it fades out.
  let length = 0
  const timeline = parts.map((part) => {
    const start = length
    length += part.frames.length - fade
    return { part, start, end: start + part.frames.length }
  })
  const endStart = length
  length += endLength

  const clamp = (value) => Math.max(0, Math.min(1, value))
  function moment(at, first = 0, last = timeline.length - 1) {
    const shown = timeline
      .slice(first, last + 1)
      .filter(({ start, end }) => at >= start && at < end)
    const views = shown.map(({ part, start }, index) => ({
      view: viewOf(part, at - start),
      // The first view stays solid, so the page does not shine through.
      opacity: index === 0 ? 1 : clamp((at - start + 1) / fade)
    }))
    return { views, ...captionAt(at), end: clamp((at - endStart + 1) / fade) }
  }
  // One line of captions for the whole video, with a short fade around changes.
  const captions = Array.from({ length }, (_, at) => {
    const scene = timeline.findLast(({ start }) => at >= start)
    const frames = scene.part.frames
    return frames[Math.min(at - scene.start, frames.length - 1)].caption
  })
  function captionAt(at) {
    const reach = 6
    let distance = reach
    for (let i = 0; i < reach; i++)
      if (
        (captions[at + i + 1] ?? captions[at]) !== captions[at] ||
        (captions[at - i - 1] ?? captions[at]) !== captions[at]
      ) {
        distance = i
        break
      }
    return {
      caption: captions[at],
      captionOpacity: (distance + 1) / (reach + 1)
    }
  }

  const video = join(work, 'done', 'launch-video.mp4')
  await encode(video, length, moment)
  await publish(video)

  const indexOf = (name) => parts.findIndex((part) => part.name === name)

  // One scene alone. Its last frames fade back into its first ones.
  const loopIndex = indexOf('stable-update')
  const { part: loopPart, start: loopStart, end } = timeline[loopIndex]
  const loopEnd = end - loopStart
  const loop = join(work, 'done', 'stable-update-loop.mp4')
  const loopBack = Math.round(0.6 * FPS)
  // Nothing moves at the end, so its last frame can stay for a while.
  const hold = Math.round(1.6 * FPS)
  await encode(
    loop,
    loopEnd - loopBack + hold,
    (index) => {
      const at = index + loopBack
      const state = {
        ...moment(loopStart + Math.min(at, loopEnd - 1), loopIndex, loopIndex),
        captionOpacity: 1,
        end: 0
      }
      state.caption = loopPart.frames[0].caption
      const back = at - (loopEnd + hold - loopBack)
      if (back >= 0)
        state.views.push({
          view: viewOf(loopPart, back),
          opacity: (back + 1) / (loopBack + 1)
        })
      return state
    },
    ['-vf', 'scale=1280:720:flags=lanczos']
  )
  await publish(loop)

  // Stills: the last frame of each scene, before the next one fades in.
  const still = async (name, state, clip) => {
    await show(state)
    const file = join(work, 'done', name)
    await page.screenshot({ path: file, ...(clip && { clip }) })
    await publish(file)
  }
  const lastMoment = (name) => {
    const index = indexOf(name)
    return {
      ...moment(timeline[index].end - fade - 8, index, index),
      captionOpacity: 1,
      end: 0
    }
  }
  await still('still-1-stable-update.png', lastMoment('stable-update'))
  await still('still-2-service-map.png', {
    ...picture('service-map', true),
    caption: lastMoment('service-map').caption
  })
  await still('still-3-knowledge-graph.png', lastMoment('knowledge-graph'))
  await still('still-4-agent-replay.png', lastMoment('agent-replay'))
  await still('poster.png', {
    ...picture('shop-map'),
    caption: lastMoment('shop-map').caption
  })
  await still(
    'social-card.png',
    {
      ...picture('social-card'),
      caption: 'A graph library for TypeScript and React',
      card: true
    },
    { x: 0, y: 0, width: 1200, height: 630 }
  )

  /** A frame that a scene has kept with film.picture(). */
  function picture(name, withCursor = false) {
    const part = parts.find(({ pictures }) => pictures[name])
    const { index, camera } = part.pictures[name]
    const view = { ...viewOf(part, index), camera, click: null }
    if (!withCursor) view.cursor.shown = false
    return { views: [{ view, opacity: 1 }], captionOpacity: 1, end: 0 }
  }

  async function encode(file, count, stateAt, filters = []) {
    const ffmpeg = spawn(
      'ffmpeg',
      [
        ...['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg'],
        ...['-framerate', String(FPS), '-i', '-'],
        ...filters,
        ...['-c:v', 'libx264', '-preset', 'slow', '-crf', '17'],
        ...['-pix_fmt', 'yuv420p', '-color_range', 'tv'],
        ...['-movflags', '+faststart', '-an', file]
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] }
    )
    const closed = once(ffmpeg, 'close')
    for (let index = 0; index < count; index++) {
      await show(stateAt(index))
      const image = await page.screenshot({ type: 'jpeg', quality: 97 })
      if (!ffmpeg.stdin.write(image)) await once(ffmpeg.stdin, 'drain')
    }
    ffmpeg.stdin.end()
    const [code] = await closed
    if (code !== 0) throw new Error(`ffmpeg stopped with code ${code}`)
  }

  async function publish(file) {
    const name = file.slice(join(work, 'done').length + 1)
    await copyFile(file, join(output, name))
    console.log(join(output, name))
  }
}
