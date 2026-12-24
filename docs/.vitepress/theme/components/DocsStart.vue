<script setup lang="ts">
import { useData, withBase } from 'vitepress'
import type { DefaultTheme } from 'vitepress'
import { computed, onMounted, ref } from 'vue'

type Item = DefaultTheme.SidebarItem

const { theme, frontmatter } = useData()
const pages = (items: Item[]): Item[] =>
  items.flatMap((item) => (item.items ? pages(item.items) : [item]))
const menu = theme.value.sidebar as Item[]

// The index is the docs menu, so both always list the same pages in one order.
const areas = computed(() =>
  menu
    .filter((group) => group.items)
    .map((group) => ({
      name: group.text!,
      text: frontmatter.value.areas[group.text!],
      pages: pages(group.items!)
    }))
)
const project = menu.filter((item) => !item.items)

// Phones show the first pages of an area. The rest follows on request.
const short = 3
const open = ref(new Set<string>())
const ready = ref(false)
onMounted(() => (ready.value = true))
function toggle(name: string) {
  if (!open.value.delete(name)) open.value.add(name)
}
</script>

<template>
  <main class="docs-start">
    <section class="docs-hero" aria-labelledby="docs-title">
      <div class="docs-hero-copy">
        <p class="eyebrow">Developer guides</p>
        <h1 id="docs-title">Build your <em>first graph.</em></h1>
        <p>
          Connect three services, inspect a dependency and add a payment service
          without losing your selection.
        </p>
        <div class="docs-hero-actions">
          <a
            class="docs-button primary"
            :href="withBase('/getting-started/react.html')"
            >Start with React <span aria-hidden="true">→</span></a
          >
          <a
            class="docs-button"
            :href="withBase('/getting-started/vanilla.html')"
            >Start with TypeScript</a
          >
        </div>
        <a
          class="docs-hero-link"
          :href="withBase('/concepts/how-it-works.html')"
          >How it works</a
        >
      </div>

      <a
        class="starter-preview"
        href="/vanilla/quick-start/index.html"
        target="_self"
      >
        <span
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
        <svg
          viewBox="0 70 640 366"
          role="img"
          aria-label="Gateway connects to Orders, which connects to Database. The connection from Orders to Database is selected. Payments can be added."
        >
          <g class="link">
            <path d="M136 292 L268 176" />
            <path class="next" d="M356 168 L528 168" />
          </g>
          <path class="head" d="M278 167 l-7 18 l-12 -14 Z" />
          <g class="link chosen"><path d="M344 196 L461 304" /></g>
          <path class="head chosen" d="M475 317 l-22 -8 l14 -15 Z" />

          <g class="gateway" transform="translate(104 320)">
            <circle r="42" />
            <path
              class="mark"
              transform="scale(3.2)"
              d="M-3 -3L-6 0L-3 3M3 -3L6 0L3 3M1 -5L-1 5"
            />
            <text y="76">Gateway</text>
          </g>
          <g class="orders" transform="translate(308 164)">
            <circle class="halo" r="60" style="fill: none" />
            <circle r="52" />
            <path
              class="mark"
              transform="scale(3.8)"
              d="M-4 -6H2L5 -3V6H-4ZM1 -5V-2H4M-2 1H3M-2 4H2"
            />
            <text y="94">Orders</text>
          </g>
          <g class="database" transform="translate(506 346)">
            <circle r="42" />
            <path
              class="mark"
              transform="scale(3.2)"
              d="M-5 -4a5 2 0 1 0 10 0a5 2 0 1 0 -10 0V4a5 2 0 0 0 10 0V-4M-5 0a5 2 0 0 0 10 0"
            />
            <text y="76">Database</text>
          </g>
          <g class="next" transform="translate(566 168)">
            <circle r="36" />
            <path class="mark" transform="scale(2.4)" d="M-5 0H5M0 -5V5" />
            <text y="68">Payments</text>
          </g>
        </svg>
        <span>TypeScript quickstart <strong>Open demo →</strong></span>
      </a>
    </section>

    <div class="docs-index" :class="{ ready }">
      <section v-for="area in areas" :key="area.name" class="docs-area">
        <div>
          <h2>{{ area.name }}</h2>
          <p>{{ area.text }}</p>
        </div>
        <div>
          <ul :class="{ open: open.has(area.name) }">
            <li v-for="page in area.pages" :key="page.link">
              <a :href="withBase(page.link!)" :target="page.target">{{
                page.text
              }}</a>
            </li>
          </ul>
          <button
            v-if="area.pages.length > short"
            type="button"
            :aria-expanded="open.has(area.name)"
            @click="toggle(area.name)"
          >
            {{
              open.has(area.name)
                ? 'Show fewer pages'
                : `Show all ${area.pages.length} pages`
            }}<span class="visually-hidden">: {{ area.name }}</span>
          </button>
        </div>
      </section>
      <section class="docs-area">
        <div class="vp-doc docs-status"><slot /></div>
        <div>
          <ul class="open">
            <li v-for="page in project" :key="page.link">
              <a :href="withBase(page.link!)">{{ page.text }}</a>
            </li>
          </ul>
        </div>
      </section>
    </div>
  </main>
</template>
