import { mountAppearance } from '../examples/shared/product-appearance.ts'

const root = globalThis.document.documentElement
const select = globalThis.document.querySelector('.reader-appearance')
if (select) {
  mountAppearance(
    root,
    select,
    globalThis.matchMedia('(prefers-color-scheme: dark)'),
    () => globalThis.localStorage,
    (mode) => {
      root.dataset.theme = mode
    }
  )
  select.hidden = false
}

const doc = globalThis.document
const header = doc.querySelector('.reader-nav')
const siteMenu = header?.querySelector('.reader-menu')
if (siteMenu) {
  const show = (open) => {
    siteMenu.setAttribute('aria-expanded', String(open))
    header.dataset.menu = open ? 'open' : 'closed'
  }
  siteMenu.hidden = false
  show(false)
  siteMenu.addEventListener('click', () => show(header.dataset.menu !== 'open'))
  header.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || header.dataset.menu !== 'open') return
    show(false)
    siteMenu.focus()
  })
  doc.addEventListener('click', (event) => {
    if (!header.contains(event.target)) show(false)
  })
}

const menu = doc.querySelector('#tsd-toolbar-menu-trigger')
if (menu) {
  const sidebar = doc.querySelector('#api-menu')
  const close = sidebar.querySelector('.reader-close')
  const outside = doc.querySelectorAll(
    '.reader-skip, header, #api-content, footer'
  )
  function setOpen(open) {
    root.classList.toggle('has-menu', open)
    menu.setAttribute('aria-expanded', String(open))
    for (const element of outside) element.inert = open
    if (open) close.focus()
    else menu.focus({ preventScroll: true })
  }
  menu.addEventListener('click', () => setOpen(true))
  doc.querySelector('.overlay').addEventListener('click', () => setOpen(false))
  sidebar.addEventListener('click', (event) => {
    if (
      root.classList.contains('has-menu') &&
      event.target.closest('a, .reader-close')
    )
      setOpen(false)
  })
  doc.addEventListener('keydown', (event) => {
    if (root.classList.contains('has-menu') && event.key === 'Escape')
      setOpen(false)
  })
  globalThis
    .matchMedia('(min-width: 770px)')
    .addEventListener('change', (event) => {
      if (event.matches && root.classList.contains('has-menu')) setOpen(false)
    })
}
