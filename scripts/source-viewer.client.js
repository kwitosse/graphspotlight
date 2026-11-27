// Progressive enhancement for /source/<path>.html. Without JS the page still
// shows highlighted code, line numbers and the raw-file link.
const document = globalThis.document
const code = document.querySelector('.source-code')
const copy = document.querySelector('[data-copy-source]')
const wrap = document.querySelector('[data-wrap-source]')
const status = document.querySelector('.source-status')

copy.hidden = false
wrap.hidden = false

copy.addEventListener('click', async () => {
  const text = code.querySelector('code').textContent
  try {
    await globalThis.navigator.clipboard.writeText(text)
    status.textContent = 'Source copied.'
  } catch {
    const range = document.createRange()
    range.selectNodeContents(code.querySelector('code'))
    const selection = globalThis.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    status.textContent = 'Source selected. Use your device’s copy command.'
  }
})

wrap.addEventListener('click', () => {
  const wrapped = wrap.getAttribute('aria-pressed') !== 'true'
  wrap.setAttribute('aria-pressed', String(wrapped))
  code.classList.toggle('is-wrapped', wrapped)
})
