<script setup lang="ts">
import { useData, withBase } from 'vitepress'

// The footer of Home and the gallery (examples/gallery/index.html).
const { frontmatter } = useData()
const columns = {
  Learn: [
    ['Documentation', '/docs/'],
    ['Quickstart', '/docs/getting-started/'],
    ['API reference', '/docs/api/reference/index.html']
  ],
  Explore: [
    ['Examples', '/gallery/#examples'],
    ['Storybook', '/storybook/'],
    ['Playground', '/playground/index.html']
  ],
  Project: [
    ['Blog', '/blog/'],
    ['GitHub', 'https://github.com/kwitosse/graphspotlight'],
    ['Project status', '/docs/project-status.html'],
    ['Roadmap', '/docs/roadmap.html'],
    ['Troubleshooting', '/docs/troubleshooting.html'],
    ['Contribute', '/docs/contributing.html'],
    [
      'Suggest a feature',
      'https://github.com/kwitosse/graphspotlight/discussions/categories/ideas'
    ]
  ]
}
</script>

<template>
  <footer class="docs-footer">
    <div>
      <a href="/" target="_self" aria-label="GraphSpotlight home">
        <img
          v-for="mode in ['light', 'dark']"
          :key="mode"
          class="brand-signature"
          :class="mode"
          :src="withBase(`/brand/lockup-${mode}.svg`)"
          width="431"
          height="64"
          alt=""
          loading="lazy"
        />
      </a>
      <p>
        A TypeScript library for interactive graphs. The code is under the MIT
        license and the npm packages are in alpha.
      </p>
    </div>
    <nav class="docs-footer-links" aria-label="Project links">
      <div v-for="(links, title) in columns" :key="title">
        <h2>{{ title }}</h2>
        <a
          v-for="[text, href] in links"
          :key="href"
          :href="href"
          target="_self"
          >{{ text }}</a
        >
      </div>
    </nav>
    <nav
      v-if="frontmatter.comparisons?.length"
      class="compare-links"
      aria-label="Compare"
    >
      <strong>Compare</strong>
      <a
        v-for="item in frontmatter.comparisons"
        :key="item.href"
        :href="item.href"
        :aria-label="`GraphSpotlight vs. ${item.name}`"
        >vs. {{ item.name }}</a
      >
    </nav>
  </footer>
</template>
