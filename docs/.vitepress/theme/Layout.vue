<script setup lang="ts">
import DefaultTheme from 'vitepress/theme-without-fonts'
import DocsSidebar from './components/DocsSidebar.vue'
import SiteFooter from './components/SiteFooter.vue'
import SiteLinks from './components/SiteLinks.vue'
import { useData } from 'vitepress'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { mountAppearance } from '../../../examples/shared/product-appearance'

const { Layout } = DefaultTheme
const { page, theme } = useData()
// Name the menu group that lists this page, so the breadcrumb and menu agree.
type MenuItem = { text: string; link?: string; items?: MenuItem[] }
const lists = (item: MenuItem, link: string): boolean =>
  item.link === link || !!item.items?.some((child) => lists(child, link))
const group = computed(() => {
  const link =
    '/' +
    page.value.relativePath
      .replace(/(^|\/)index\.md$/, '$1')
      .replace(/\.md$/, '.html')
  return (theme.value.sidebar as MenuItem[]).find((item) => lists(item, link))
    ?.text
})
const appearance = ref<HTMLSelectElement>()
let stopAppearance: (() => void) | undefined
// Phones choose the appearance in the menu. The header control stays the one
// that applies and stores it.
function chooseAppearance(event: Event) {
  if (!appearance.value) return
  appearance.value.value = (event.target as HTMLSelectElement).value
  appearance.value.dispatchEvent(new Event('change'))
}

// VitePress 1.6 can activate its search focus trap after focusing the input,
// losing the opening element as its return target. Keep one origin per session.
let searchOrigin: HTMLElement | undefined
let returnFocusTimer: ReturnType<typeof setTimeout> | undefined
let searchRemovalObserver: MutationObserver | undefined
function rememberSearchTrigger(event: MouseEvent) {
  if (!(event.target instanceof Element)) return
  const button = event.target.closest<HTMLButtonElement>('#local-search button')
  if (button) {
    clearTimeout(returnFocusTimer)
    searchOrigin = button
  }
}
function handleSearchKey(event: KeyboardEvent) {
  const open = document.querySelector('.VPLocalSearchBox')
  if (!open) {
    const active = document.activeElement
    const editing =
      active instanceof HTMLElement &&
      (active.isContentEditable ||
        /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName))
    if (
      (event.key === 'k' && (event.ctrlKey || event.metaKey)) ||
      (event.key === '/' && !editing)
    ) {
      clearTimeout(returnFocusTimer)
      searchOrigin = active instanceof HTMLElement ? active : undefined
    }
    return
  }
  if (event.key !== 'Escape') return
  const origin = searchOrigin
  searchOrigin = undefined
  if (!origin) return
  void nextTick(() => {
    // The trap schedules its own focus restoration; enqueue ours after release.
    returnFocusTimer = setTimeout(() => {
      if (origin.isConnected && !document.querySelector('.VPLocalSearchBox'))
        origin.focus()
    }, 0)
  })
}
onMounted(() => {
  if (appearance.value) {
    stopAppearance = mountAppearance(
      document.documentElement,
      appearance.value,
      matchMedia('(prefers-color-scheme: dark)'),
      () => localStorage
    )
  }

  document.addEventListener('click', rememberSearchTrigger, true)
  document.addEventListener('keydown', handleSearchKey, true)
  // VitePress teleports this modal directly under body. Observe only removal of
  // that root, covering result navigation, backdrop and the close button too.
  searchRemovalObserver = new MutationObserver((records) => {
    if (
      records.some((record) =>
        [...record.removedNodes].some(
          (node) => node instanceof Element && node.matches('.VPLocalSearchBox')
        )
      )
    )
      searchOrigin = undefined
  })
  searchRemovalObserver.observe(document.body, { childList: true })
})
onUnmounted(() => {
  stopAppearance?.()
  document.removeEventListener('click', rememberSearchTrigger, true)
  document.removeEventListener('keydown', handleSearchKey, true)
  searchRemovalObserver?.disconnect()
  clearTimeout(returnFocusTimer)
})
</script>

<template>
  <Layout>
    <template #sidebar-nav-before>
      <DocsSidebar />
    </template>
    <template #doc-before>
      <nav aria-label="Breadcrumb" class="docs-location">
        <a href="/docs/">Docs</a>
        <span
          v-if="
            page.relativePath.startsWith('compare/') &&
            page.relativePath !== 'compare/index.md'
          "
        >
          <a href="./" aria-label="Compare graph libraries">Compare</a>
        </span>
        <span v-else-if="group && group !== page.title">{{ group }}</span>
      </nav>
    </template>
    <template #nav-bar-content-before>
      <SiteLinks class="docs-primary" />
    </template>
    <template #nav-bar-content-after>
      <a class="docs-start-link" href="/docs/getting-started/"
        >Get started <span aria-hidden="true">→</span></a
      >
      <div class="docs-appearance">
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
        >
          <circle cx="12" cy="12" r="9" />
          <path fill="currentColor" d="M12 3a9 9 0 0 0 0 18Z" />
        </svg>
        <select ref="appearance" title="Appearance" aria-label="Appearance">
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </div>
    </template>
    <template #nav-screen-content-before>
      <SiteLinks class="docs-primary-mobile" />
      <a class="docs-start-link" href="/docs/getting-started/"
        >Get started <span aria-hidden="true">→</span></a
      >
      <label class="docs-menu-appearance">
        Appearance
        <select :value="appearance?.value" @change="chooseAppearance">
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
    </template>
    <template #layout-bottom>
      <SiteFooter v-if="page.relativePath === 'index.md'" />
    </template>
    <template #not-found>
      <main class="missing-page" aria-labelledby="missing-page-title">
        <p class="missing-page-code">404</p>
        <h1 id="missing-page-title">This page could not be found</h1>
        <p>
          The link may be incomplete, or the page may have moved. Search the
          docs or start from one of these pages.
        </p>
        <nav aria-label="Page recovery">
          <a href="/docs/" target="_self">Open documentation</a>
          <a href="/docs/api/tasks.html" target="_self">Find an API by task</a>
          <a href="/docs/api/reference/index.html" target="_self"
            >Browse current API</a
          >
        </nav>
        <p>
          Looking for an older API symbol? GraphSpotlight is a development
          preview. Check the revision used by your example, then search the
          current API by symbol or task. An unknown link does not establish a
          replacement.
          <a
            href="/docs/releases.html#compatibility-expectations"
            target="_self"
            >Check preview compatibility</a
          >.
        </p>
      </main>
    </template>
  </Layout>
</template>
