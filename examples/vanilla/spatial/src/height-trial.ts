import type { GraphId } from '@graphspotlight/core'

/** The pilot is local to this example. Reloading starts an independent trial. */
export function mountHeightTrial(options: {
  view: 'elevation' | 'spatial'
  fixture: 'A' | 'B'
  target: GraphId
  difference: number
  selected: () => GraphId | null
}) {
  const main = document.querySelector('main')!
  const prompt = document.querySelector<HTMLElement>('main > p')!
  const task =
    'Select the higher of the two devices with measured heights. Report how much higher it is, in metres, and enter its system ID.'
  prompt.textContent = task
  // Both conditions retain their shared device list and selection details.
  // Lock the graph, physical binding and view for the entire timed attempt.
  for (const element of document.querySelectorAll<HTMLElement>(
    'input[name="view"], input[name="mode"]'
  ))
    element.closest('fieldset')!.hidden = true
  for (const selector of ['#dependents', '#clear', '#export', '#share']) {
    document.querySelector<HTMLElement>(selector)!.hidden = true
  }
  if (options.view === 'elevation') {
    document.querySelector<HTMLElement>('.toolbar')!.hidden = true
    document.querySelector<HTMLElement>('#controls-help')!.hidden = true
    document.querySelector<HTMLElement>('#center')!.hidden = true
  }

  const gate = document.createElement('dialog')
  gate.className = 'trial-gate'
  gate.setAttribute('aria-labelledby', 'trial-title')
  gate.innerHTML = `<h2 id="trial-title">Surveyed device task</h2>
    <p></p><button type="button">Start trial</button>`
  gate.querySelector('p')!.textContent = task
  document.body.append(gate)
  gate.addEventListener('cancel', (event) => event.preventDefault())

  function showGate() {
    gate.showModal()
    main.inert = true
  }

  const form = document.createElement('form')
  form.className = 'trial-answer'
  form.innerHTML = `<label>Height difference (m) <input name="difference" type="number" step="any"></label>
    <label>System ID <input name="system" type="text" autocomplete="off" spellcheck="false"></label>
    <button type="submit">Submit current selection and answers</button>
    <button type="button">End without answering</button>`
  prompt.after(form)

  let started: number | null = null
  const picks: { id: GraphId; origin: string }[] = []
  const start = gate.querySelector('button')!
  start.addEventListener(
    'click',
    () => {
      main.inert = false
      gate.close()
      prompt.tabIndex = -1
      prompt.focus()
      started = performance.now()
    },
    { once: true }
  )

  function finish(submitted: boolean) {
    if (started === null) return
    const elapsedMs = Math.round(performance.now() - started)
    started = null
    const answers = new FormData(form)
    const metres = String(answers.get('difference')).trim()
    const system = String(answers.get('system')).trim()
    const selected = options.selected()
    const correct = {
      selection: submitted && selected === options.target,
      difference:
        submitted && metres !== '' && Number(metres) === options.difference,
      system: submitted && system.toUpperCase() === String(options.target)
    }
    const record = {
      protocol: 'surveyed-heights-v1',
      fixture: options.fixture,
      view: options.view,
      submitted,
      elapsedMs,
      selected,
      metres,
      system,
      correct,
      success: Object.values(correct).every(Boolean),
      nonTargetPicks: picks.filter((pick) => pick.id !== options.target).length,
      picks
    }
    const link = document.createElement('a')
    link.download = `surveyed-heights-${options.fixture}-${options.view}.json`
    link.href =
      'data:application/json;charset=utf-8,' +
      encodeURIComponent(JSON.stringify(record, null, 2))
    link.textContent = 'Save trial record'
    gate.querySelector('h2')!.textContent = 'Trial complete'
    gate.querySelector('p')!.textContent =
      'Save the record before opening the next trial.'
    start.replaceWith(link)
    showGate()
    link.focus()
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    finish(true)
  })
  form
    .querySelector('button[type="button"]')!
    .addEventListener('click', () => finish(false))
  showGate()
  return (id: GraphId, origin: string) => {
    if (started !== null) picks.push({ id, origin })
  }
}
