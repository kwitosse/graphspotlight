// Five tasks that people have in a large graph, done with a real mouse and
// keyboard. Counts what a person has to do and how long the graph takes to
// answer. The time that people need to read and think is not part of it.
import { summarize } from '../timing.mjs'
import { withBrowser } from './browser.mjs'

export const run = (options) => withBrowser('navigation', options, work)

async function work(browser, url, { nodes, runs = 3 }) {
  const samples = []
  for (let run = 0; run < runs; run++)
    samples.push(await once(browser, url, nodes))
  const tasks = {}
  for (const name of Object.keys(samples[0].tasks)) {
    const all = samples.map((sample) => sample.tasks[name])
    const { median, p95 } = summarize(all.map(({ ms }) => ms))
    tasks[name] = {
      steps: all[0].steps,
      solved: all.every(({ solved }) => solved),
      ms: { median, p95 },
      blockedMs: Math.max(...all.map(({ blockedMs }) => blockedMs))
    }
  }
  return { tasks, errors: samples.flatMap(({ errors }) => errors) }
}

async function once(browser, url, nodes) {
  const errors = []
  const load = async () => {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 }
    })
    page.on('pageerror', ({ message }) => errors.push(message))
    await page.goto(url)
    await page.waitForFunction(() => window.bench)
    await page.evaluate((count) => window.bench.prepare(count), nodes)
    return page
  }
  const page = await load()
  const { node, far, failed } = await page.evaluate(() => window.bench.target())
  const opened = await page.evaluate(() => window.bench.open('teams'))
  const look = () => page.evaluate(() => window.bench.look())
  const tasks = {}
  let current
  const step = async (act) => {
    await page.evaluate(() => window.bench.start())
    await act()
    const { ms, blockedMs } = await page.evaluate(() => window.bench.finish())
    current.steps++
    current.ms += ms
    current.blockedMs = Math.max(current.blockedMs, blockedMs)
  }
  const task = async (name, act, first = { ms: 0, blockedMs: 0 }) => {
    current = { steps: 0, ...first }
    current.solved = await act()
    tasks[name] = current
  }
  // The button of a closed group also names the number of hidden nodes.
  const button = (name) =>
    page.getByRole('button', { name: new RegExp(`^${name}( \\+\\S+)?$`) })
  const press = (name) =>
    step(() =>
      button(name)
        .click({ timeout: 60_000 })
        .catch(({ message }) => {
          const cover = /.*intercepts pointer events/.exec(message)?.[0].trim()
          throw new Error(`Could not press ${name}. ${cover ?? message}`)
        })
    )
  /** Opens a group. A small one shows its button only after zooming in. */
  const isOpen = (name) => page.evaluate((id) => window.bench.isOpen(id), name)
  const openGroup = async (name) => {
    // A closed department remembers which of its teams were open.
    if (await isOpen(name)) return
    for (let tries = 0; tries < 8 && !(await button(name).count()); tries++)
      await step(async () => {
        const { x, y } = await page.evaluate(
          (key) => window.bench.place(key),
          JSON.stringify(['graphora', 'group', name])
        )
        await page.mouse.move(x, y)
        await page.mouse.wheel(0, -400)
      })
    await press(name)
    if (!(await isOpen(name))) errors.push(`${name} did not open.`)
  }
  /** Closes a department. The button of its team can cover its own. */
  const closeGroups = async ({ data }) => {
    if (!(await isOpen(data.department))) return
    // After a search, the camera is close to one node.
    if (!(await button(data.department).count()))
      await press('Show whole graph')
    const free = await button(data.department)
      .click({ trial: true, timeout: 500 })
      .then(
        () => true,
        () => false
      )
    if (!free) await press(data.team)
    await press(data.department)
  }
  const menu = async (id, entry) => {
    const { x, y } = id
      ? await page.evaluate((key) => window.bench.place(key), id)
      : { x: 640, y: 20 }
    await step(() => page.mouse.click(x, y, { button: 'right' }))
    await step(() => page.getByRole('menuitem', { name: entry }).click())
  }
  const search = async (text) => {
    await step(() => page.getByRole('combobox').click())
    await step(() => page.keyboard.type(text))
    await step(() => page.keyboard.press('Enter'))
  }

  await task(
    'open the graph',
    async () => (await look()).ids.length <= 50,
    opened
  )
  await task('find a service', async () => {
    await search(node.label)
    if (!(await look()).ids.includes(node.id)) {
      await openGroup(node.data.department)
      await openGroup(node.data.team)
      await search(node.label)
    }
    return (await look()).ids.includes(node.id)
  })
  await task('see its neighbors in another team', async () => {
    await menu(node.id, 'Show neighbors')
    const named = async () =>
      (await page.getByText(far.label, { exact: true }).count()) > 0 ||
      (await look()).ids.includes(far.id)
    if (!(await named())) {
      if (far.data.department !== node.data.department)
        await openGroup(far.data.department)
      await openGroup(far.data.team)
    }
    return named()
  })
  await task('go back to the overview', async () => {
    await menu(null, 'Show everything')
    if (far.data.department !== node.data.department) await closeGroups(far)
    await closeGroups(node)
    return (await look()).shown === 12
  })
  await task('find what failed in a team', async () => {
    await press('Filter')
    await step(() => page.getByRole('checkbox', { name: /^ok/ }).click())
    await openGroup(node.data.department)
    await openGroup(node.data.team)
    const names = async () => (await look()).ids
    if ((await names()).length < (await look()).shown)
      await press('Show whole graph')
    const ids = await names()
    return failed.length > 0 && failed.every((id) => ids.includes(id))
  })
  const findsGroups = await page.evaluate(() => window.bench.findsGroups)
  await page.close()
  if (!findsGroups) return { tasks, errors }

  // The same data in an app that knows no groups.
  const bare = await load()
  const found = await bare.evaluate(() => window.bench.open('overview'))
  tasks['open it without own groups'] = {
    steps: 0,
    ...found,
    solved: (await bare.evaluate(() => window.bench.look())).shown <= 50
  }
  await bare.close()
  return { tasks, errors }
}
