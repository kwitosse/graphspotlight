// Checks what each library offers keyboards and screen readers by default.
// Usage: node a11y.mjs [--out a11y.json]. This reads Chrome's accessibility
// tree. It does not replace a test with a real screen reader.
/* global window, document */
import { writeFileSync } from 'node:fs'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'

import { browserDefaults, launch, parseOptions, serveDist } from './browser.mjs'

const options = parseOptions({ ...browserDefaults, out: 'a11y.json' })
// The last two move an item after selecting it, if the library allows that.
const KEYS = [
  'Enter',
  'Space',
  'ArrowRight',
  '+',
  '-',
  'Enter ArrowRight',
  'Enter Shift+ArrowRight'
]
const NAMES = ['Gateway', 'Orders', 'Database']

const server = await serveDist()
const browser = await launch(options)
const report = {}
try {
  for (const library of ['graphspotlight', 'react-flow', 'cytoscape', 'sigma'])
    report[library] = await audit(library)
} finally {
  await browser.close()
  server.close()
}
writeFileSync(options.out, `${JSON.stringify(report, null, 2)}\n`)
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)

async function audit(library) {
  const page = await open(library)
  const cdp = await page.context().newCDPSession(page)
  const { nodes } = await cdp.send('Accessibility.getFullAXTree')
  const exposed = nodes
    .filter((node) => !node.ignored)
    .map((node) => ({ role: node.role?.value, name: node.name?.value ?? '' }))
    .filter(
      ({ role, name }) =>
        !['RootWebArea', 'InlineTextBox', 'generic', 'none'].includes(role) &&
        !['Before', 'After'].includes(name)
    )

  await page.focus('#before')
  const stops = []
  for (let count = 0; count < 40; count++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const element = document.activeElement
      return {
        id: element.id,
        tag: element.localName,
        role: element.getAttribute('role'),
        name:
          element.getAttribute('aria-label') ??
          element.textContent.trim().slice(0, 60),
        inside: document.querySelector('#graph').contains(element)
      }
    })
    if (stop.id === 'after' || stop.tag === 'body') break
    stops.push(stop)
  }

  // Every key goes to every stop, on a fresh page per key.
  const keys = {}
  await Promise.all(
    KEYS.map(async (sequence) => {
      const changed = await press(library, sequence, stops.length)
      if (changed.length > 0) keys[sequence] = changed
    })
  )
  await page.close()
  return {
    exposed,
    nodesReadable: NAMES.filter((name) =>
      exposed.some((item) => item.name.includes(name))
    ).length,
    tabStops: stops.map(({ tag, role, name, inside }) => ({
      tag,
      role,
      name,
      inside
    })),
    keysThatChange: keys
  }
}

async function open(library) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 1000 }
  })
  await page.goto(
    `${server.url}/a11y.html?library=${encodeURIComponent(library)}`
  )
  await page.waitForFunction(() => window.snapshot !== undefined)
  await sleep(500)
  return page
}

/** Lists which kinds of state the last key of a sequence changed. */
async function press(library, sequence, stopCount) {
  const page = await open(library)
  const keys = sequence.split(' ')
  const last = keys.pop()
  const changed = new Set()
  for (let index = 0; index < stopCount; index++) {
    await page.focus('#before')
    for (let step = 0; step <= index; step++) await page.keyboard.press('Tab')
    for (const key of keys) await page.keyboard.press(key)
    await sleep(100)
    const before = await page.evaluate(() => window.snapshot())
    await page.keyboard.press(last)
    await sleep(100)
    const after = await page.evaluate(() => window.snapshot())
    for (const part of ['camera', 'selection', 'positions'])
      if (before[part] !== after[part]) changed.add(part)
  }
  await page.close()
  return [...changed]
}
