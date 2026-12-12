<script setup lang="ts">
import { data as examples } from '../../examples.data'

// Reuse the gallery's SDK captures on this page only.
const previews = import.meta.glob<string>(
  '../../../../examples/gallery/previews/*.webp',
  {
    import: 'default',
    query: '?url',
    eager: true
  }
)
const previewFor = (id: string) =>
  previews[`../../../../examples/gallery/previews/${id}.webp`]

const sections = [
  {
    id: 'vanilla',
    title: 'Vanilla TypeScript',
    description: 'Work directly with the graph engine.'
  },
  {
    id: 'react',
    title: 'React',
    description: 'Connect graph state to React components.'
  },
  {
    id: 'vue',
    title: 'Vue',
    description: 'Render a graph with the Vue 3 binding.'
  },
  {
    id: 'performance',
    title: 'Performance',
    description: 'Exercise realistic graph sizes and runtime behavior.'
  }
] as const
</script>

<template>
  <div class="example-catalog">
    <section
      v-for="section in sections"
      :id="section.id"
      :key="section.id"
      class="example-section"
    >
      <div class="example-section-heading">
        <h2>{{ section.title }}</h2>
        <p>{{ section.description }}</p>
      </div>
      <div class="example-grid">
        <article
          v-for="example in examples[section.id]"
          :key="example.id"
          class="example-card"
          :data-example-id="example.id"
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
          <h3>{{ example.title }}</h3>
          <p>{{ example.description }}</p>
          <ul class="example-features" aria-label="Features">
            <li v-for="feature in example.features" :key="feature">
              {{ feature.replaceAll('-', ' ') }}
            </li>
          </ul>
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
        </article>
      </div>
    </section>
  </div>
</template>
