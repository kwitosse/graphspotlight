<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { data as examples } from '../../examples.data'
import chapters from '../../../../examples/gallery/chapters.json'
import chapterAliases from '../../../../examples/gallery/chapter-aliases.json'

const previews = import.meta.glob<string>(
  '../../../../examples/gallery/previews/*.webp',
  { import: 'default', query: '?url', eager: true }
)
const previewFor = (id: string) =>
  previews[`../../../../examples/gallery/previews/${id}.webp`]

const platforms = {
  all: 'All',
  vanilla: 'TypeScript',
  react: 'React',
  vue: 'Vue',
  performance: 'Performance'
} as const
const byId = new Map(
  Object.values(examples)
    .flat()
    .map((example) => [example.id, example])
)
const catalog = chapters.map((chapter) => ({
  ...chapter,
  examples: chapter.examples.map((id) => {
    const example = byId.get(id)
    if (!example) throw new Error(`Unknown gallery example: ${id}`)
    return example
  })
}))

// Preserve shared framework links (#react) when jumping to a task (#react--explore).
const tasks = ref<HTMLDetailsElement>()
const platform = ref('all')
const anchor = (task: string) =>
  platform.value === 'all' ? task : `${platform.value}--${task}`
const visible = computed(() =>
  catalog
    .map((chapter) => ({
      ...chapter,
      examples: chapter.examples.filter(
        (example) =>
          platform.value === 'all' || example.section === platform.value
      )
    }))
    .filter((chapter) => chapter.examples.length)
)

// Categories were renamed. Links shared under an earlier name still resolve.
function currentAnchor(hash: string) {
  const parts = hash.split('--')
  const chapter = parts.pop()!
  const renamed: Record<string, string> = chapterAliases
  return [...parts, renamed[chapter] ?? chapter].join('--')
}

function syncFilter() {
  const id = currentAnchor(location.hash.slice(1))
  const [key] = id.split('--')
  platform.value = Object.hasOwn(platforms, key) ? key : 'all'
  // Filtered anchors may not exist when VitePress tries to restore a deep link.
  if (visible.value.some((chapter) => anchor(chapter.id) === id)) {
    void nextTick(() => document.getElementById(id)?.scrollIntoView())
  }
}
onMounted(() => {
  if (tasks.value && matchMedia('(max-width: 640px)').matches) {
    tasks.value.open = false
  }
  syncFilter()
  window.addEventListener('hashchange', syncFilter)
})
onUnmounted(() => window.removeEventListener('hashchange', syncFilter))
</script>

<template>
  <nav class="catalog-platforms" aria-label="Filter examples by platform">
    <a
      v-for="(label, key) in platforms"
      :id="key"
      :key="key"
      :href="`#${key}`"
      :aria-current="platform === key ? 'true' : undefined"
      >{{ label }}</a
    >
  </nav>

  <details ref="tasks" class="catalog-tasks" open>
    <summary>Jump to a category</summary>
    <nav class="catalog-jumps" aria-label="Jump to a category">
      <a
        v-for="chapter in visible"
        :key="chapter.id"
        :href="`#${anchor(chapter.id)}`"
      >
        {{ chapter.label }} <span>{{ chapter.examples.length }}</span>
      </a>
    </nav>
  </details>

  <div class="example-catalog">
    <section
      v-for="chapter in visible"
      :id="anchor(chapter.id)"
      :key="chapter.id"
      class="example-section"
      tabindex="-1"
    >
      <div class="example-section-heading">
        <h2>{{ chapter.label }}</h2>
        <a :href="`#${platform}`"
          >All categories <span aria-hidden="true">↑</span></a
        >
      </div>
      <p>{{ chapter.summary }}</p>
      <div class="example-grid">
        <article
          v-for="example in chapter.examples"
          :key="example.id"
          class="example-card"
          :data-example-id="example.id"
          :data-section="example.section"
        >
          <img
            v-if="previewFor(example.id)"
            class="example-image"
            :src="previewFor(example.id)"
            alt=""
            width="640"
            height="360"
            loading="lazy"
            decoding="async"
          />
          <span class="example-platform">{{ platforms[example.section] }}</span>
          <h3>{{ example.title }}</h3>
          <p>{{ example.description }}</p>
          <div class="example-actions">
            <a
              class="example-action example-action-primary"
              :href="example.demoHref"
              :aria-label="`Live demo: ${example.title}`"
              target="_self"
            >
              Live demo
            </a>
            <a
              class="example-action"
              :href="example.sourceHref"
              :aria-label="`View source: ${example.title}`"
              target="_self"
              >View source</a
            >
            <a
              class="example-action"
              :href="example.guideHref"
              :aria-label="`Read guide: ${example.title}`"
              >Read guide</a
            >
          </div>
          <details>
            <summary>Features</summary>
            <ul class="example-features">
              <li v-for="feature in example.features" :key="feature">
                {{ feature.replaceAll('-', ' ') }}
              </li>
            </ul>
          </details>
        </article>
      </div>
    </section>
  </div>
</template>
