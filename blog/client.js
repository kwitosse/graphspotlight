import { mountAppearance } from '../examples/shared/product-appearance.ts'

const { document, matchMedia, navigator, setTimeout } = globalThis

mountAppearance(
  document.documentElement,
  document.querySelector('#appearance'),
  matchMedia('(prefers-color-scheme: dark)'),
  () => globalThis.localStorage
)

// On phones the links scroll sideways and Blog comes last.
const links = document.querySelector('.site-links')
if (links) links.scrollLeft = links.scrollWidth

const status = document.createElement('p')
status.className = 'sr-only'
status.setAttribute('role', 'status')
document.body.append(status)

for (const button of document.querySelectorAll('[data-copy]')) {
  const label = button.firstChild
  button.hidden = false
  button.addEventListener('click', async () => {
    const code = button.closest('.post-code').querySelector('code')
    try {
      await navigator.clipboard.writeText(code.textContent)
      label.data = status.textContent = 'Copied'
    } catch {
      // Leave the code selected, so the keyboard shortcut still copies it.
      document.getSelection().selectAllChildren(code)
      label.data = 'Selected'
      status.textContent = 'Copying is blocked. The code is selected.'
    }
    setTimeout(() => {
      label.data = 'Copy'
      status.textContent = ''
    }, 2000)
  })
}
