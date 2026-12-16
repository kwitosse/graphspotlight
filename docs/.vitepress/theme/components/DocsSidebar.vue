<script setup lang="ts">
import { ref, watch } from 'vue'

const marker = ref<HTMLElement>()

watch(marker, (element, _, onCleanup) => {
  const drawerElement = element?.closest<HTMLElement>('.VPSidebar')
  if (!drawerElement) return
  const sidebar = drawerElement

  // VitePress focuses the drawer on open, but its aside has no tabindex.
  sidebar.tabIndex = -1
  const sectionSelector = '.VPSidebarItem.collapsible > .item[role="button"]'
  const mobile = matchMedia('(width < 960px)')
  let active: HTMLAnchorElement | null = null
  let wasOpen = false

  function syncSidebar() {
    const open = sidebar.classList.contains('open')
    const current = sidebar.querySelector<HTMLAnchorElement>(
      '.VPSidebarItem.is-active > .item > a'
    )
    for (const section of sidebar.querySelectorAll<HTMLElement>(
      sectionSelector
    )) {
      section.setAttribute(
        'aria-expanded',
        String(!section.parentElement!.classList.contains('collapsed'))
      )
      // The heading already toggles the group, including when its caret is clicked.
      const caret = section.querySelector<HTMLElement>('.caret')
      caret?.setAttribute('aria-hidden', 'true')
      caret?.removeAttribute('tabindex')
      caret?.removeAttribute('role')
      caret?.removeAttribute('aria-label')
    }

    if (current !== active) {
      active?.removeAttribute('aria-current')
      current?.setAttribute('aria-current', 'page')
    }
    if (current && (mobile.matches ? open && !wasOpen : current !== active)) {
      const item = current.getBoundingClientRect()
      const drawer = sidebar.getBoundingClientRect()
      const headerHeight = mobile.matches
        ? 0
        : parseFloat(getComputedStyle(sidebar).paddingTop)
      const top = drawer.top + headerHeight + 16
      const bottom = drawer.bottom - 16
      if (item.bottom > bottom) sidebar.scrollTop += item.bottom - bottom
      else if (item.top < top) sidebar.scrollTop += item.top - top
    }
    active = current
    wasOpen = open
  }

  function handleKey(event: KeyboardEvent) {
    const target = event.target as HTMLElement
    if (event.key === ' ' && target.matches(sectionSelector)) {
      event.preventDefault()
      if (!event.repeat) target.click()
    }

    if (event.key !== 'Tab' || !mobile.matches || !wasOpen) return
    const focusable = [
      ...sidebar.querySelectorAll<HTMLElement>(`a[href], ${sectionSelector}`)
    ].filter((item) => item.getClientRects().length)
    const first = focusable[0]
    const last = focusable.at(-1)
    if (event.shiftKey && (target === first || target === sidebar)) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && target === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  const observer = new MutationObserver(syncSidebar)
  observer.observe(sidebar, {
    attributes: true,
    attributeFilter: ['class'],
    childList: true,
    subtree: true
  })
  sidebar.addEventListener('keydown', handleKey)
  syncSidebar()
  onCleanup(() => {
    observer.disconnect()
    sidebar.removeEventListener('keydown', handleKey)
  })
})
</script>

<template>
  <span ref="marker" hidden />
</template>
