// Inlined after the header of a demo page: the phone menu, and closing it or
// the data panel with Escape or a press elsewhere.
;(() => {
  const { document } = globalThis
  const bar = document.querySelector('.example-bar')
  const toggle = bar.querySelector('.example-menu-toggle')
  const context = bar.querySelector('.example-context')
  const set = (open) => {
    toggle.setAttribute('aria-expanded', open)
    bar.dataset.menu = open ? 'open' : 'closed'
  }
  toggle.hidden = false
  set(false)
  toggle.addEventListener('click', () => set(bar.dataset.menu !== 'open'))
  bar.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    if (context?.open) {
      context.open = false
      context.querySelector('summary').focus()
    } else if (bar.dataset.menu === 'open') {
      set(false)
      toggle.focus()
    }
  })
  // Capture, because a graph may keep the press for itself.
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!bar.contains(event.target)) set(false)
      if (context && !context.contains(event.target)) context.open = false
    },
    true
  )
})()
