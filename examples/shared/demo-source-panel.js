const panel = globalThis.document.querySelector('.example-source-panel')
const framework = panel.querySelector('select')
const copy = panel.querySelector('[data-copy-source]')
const retry = panel.querySelector('[data-retry-source]')
const raw = panel.querySelector('[data-raw-source]')
const archive = panel.querySelector('[data-source-archive]')
const status = panel.querySelector('[role=status]')
const code = panel.querySelector('textarea')
const sources = new Map()
let request = 0

framework.closest('label').hidden = false
if (panel.open) void loadSource()
else {
  panel.addEventListener('toggle', function openSource() {
    if (!panel.open) return
    panel.removeEventListener('toggle', openSource)
    void loadSource()
  })
}
framework.addEventListener('change', loadSource)
retry.addEventListener('click', loadSource)
copy.addEventListener('click', async () => {
  const current = request
  try {
    await globalThis.navigator.clipboard.writeText(code.value)
    if (current === request) status.textContent = 'Source copied.'
  } catch {
    if (current !== request) return
    code.focus()
    code.select()
    status.textContent = 'Source selected. Use your device’s copy command.'
  }
})

async function matchesRevision() {
  const response = await globalThis.fetch('/revision.txt', {
    cache: 'no-store',
    mode: 'same-origin'
  })
  return (
    response.ok && (await response.text()).trim() === panel.dataset.revision
  )
}

async function loadSource() {
  const current = ++request
  const selected = framework.selectedOptions[0]
  const source = selected.dataset.source
  raw.href = source
  archive.href = selected.dataset.archive
  if (globalThis.document.activeElement === retry) framework.focus()
  retry.hidden = true
  copy.hidden = true
  code.hidden = true
  status.textContent = 'Loading source…'

  try {
    let text = sources.get(source)
    if (text === undefined) {
      if (!(await matchesRevision())) {
        statusForMismatch(current)
        return
      }
      const response = await globalThis.fetch(source, {
        cache: 'no-store',
        mode: 'same-origin',
        headers: { Accept: 'text/plain' }
      })
      const contentType = response.headers.get('content-type') ?? ''
      if (
        !response.ok ||
        /(?:text\/html|application\/xhtml\+xml)/i.test(contentType)
      )
        throw new Error('Source response was not successful')
      text = await response.text()
      if (!(await matchesRevision())) {
        statusForMismatch(current)
        return
      }
      sources.set(source, text)
    }
    if (current !== request) return
    code.value = text
    code.hidden = false
    copy.hidden = false
    status.textContent = ''
  } catch {
    if (current !== request) return
    retry.hidden = false
    status.textContent = 'Unable to load source. Retry or open the raw source.'
  }
}

function statusForMismatch(current) {
  if (current !== request) return
  retry.hidden = false
  status.textContent =
    'The site revision could not be verified. Retry or reload the demo for matching source.'
}
