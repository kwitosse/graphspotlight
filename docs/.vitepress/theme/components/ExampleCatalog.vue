<script setup lang="ts">
import { data as examples } from '../../examples.data'

const sections = [
  {
    id: 'vanilla',
    title: 'Vanilla TypeScript',
    description: 'Use the framework-agnostic engine directly.'
  },
  {
    id: 'react',
    title: 'React',
    description: 'Use the thin React adapter over the same engine.'
  },
  {
    id: 'vue',
    title: 'Vue',
    description: 'Use the thin Vue 3 binding over the same engine.'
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
