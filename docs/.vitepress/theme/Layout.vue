<script setup lang="ts">
import siteLinks from '../../../examples/shared/site-links.json'
import DefaultTheme, {
  VPHomeFeatures,
  VPHomeHero
} from 'vitepress/theme-without-fonts'
import DocsSidebar from './components/DocsSidebar.vue'
import starterPreview from '../../../examples/gallery/previews/vanilla-quick-start.webp'
import { useData, useRoute } from 'vitepress'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { mountAppearance } from '../../../examples/shared/product-appearance'

const { Layout } = DefaultTheme
const { page, theme } = useData()
const route = useRoute()
// The site can be mounted under a prefix. Derive the site root for each route,
// including the first server-rendered visit to a nested guide.
const siteRoot = computed(() => {
  const path = route.path
  const start = path.lastIndexOf('/docs/')
  const relative =
    start < 0 ? page.value.relativePath : path.slice(start + '/docs/'.length)
  return '../'.repeat(relative.split('/').length)
})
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
        <a href="/docs/">Developer guides</a>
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
    <template #page-top>
      <main v-if="page.relativePath === 'index.md'" class="guides-overview">
        <VPHomeHero :image="starterPreview">
          <template #home-hero-image>
            <a
              class="starter-preview"
              href="/vanilla/quick-start/index.html"
              target="_self"
            >
              <span class="starter-title"
                ><svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  width="19"
                  height="19"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <circle cx="5" cy="12" r="3" />
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <path d="M8 11l7-5M8 13l7 5" /></svg
                >Service dependencies</span
              >
              <img
                :src="starterPreview"
                width="640"
                height="360"
                alt="Gateway connects to Orders, which connects to Database"
              />
              <span>TypeScript quickstart <strong>Open demo →</strong></span>
            </a>
          </template>
        </VPHomeHero>
        <VPHomeFeatures />
        <nav
          v-if="page.frontmatter.comparisons?.length"
          class="compare-links"
          aria-label="Compare"
        >
          <strong>Compare</strong>
          <a
            v-for="item in page.frontmatter.comparisons"
            :key="item.href"
            :href="item.href"
            :aria-label="`GraphSpotlight vs. ${item.name}`"
            >vs. {{ item.name }}</a
          >
        </nav>
      </main>
    </template>
    <template #nav-bar-content-after>
      <nav class="docs-primary" aria-label="Primary">
        <a
          v-for="item in siteLinks"
          :key="item.path"
          class="product-demo-link"
          :href="siteRoot + item.path"
          target="_self"
          :aria-current="item.label === 'Docs' ? 'location' : undefined"
          >{{ item.label }}</a
        >
      </nav>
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
        <select
          title="Appearance"
          ref="appearance"
          aria-label="Appearance"
          class="product-appearance-select"
        >
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </div>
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
    <template #nav-screen-content-before>
      <nav class="docs-primary-mobile" aria-label="Primary">
        <a
          v-for="item in siteLinks"
          :key="item.path"
          class="product-demo-link"
          :href="siteRoot + item.path"
          target="_self"
          :aria-current="item.label === 'Docs' ? 'location' : undefined"
          >{{ item.label }}</a
        >
      </nav>
    </template>
  </Layout>
</template>
