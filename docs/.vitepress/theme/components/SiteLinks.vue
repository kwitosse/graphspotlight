<script setup lang="ts">
import { useData, useRoute } from 'vitepress'
import { computed } from 'vue'
import siteLinks from '../../../../examples/shared/site-links.json'

const { page } = useData()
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
</script>

<template>
  <nav aria-label="Primary">
    <a
      v-for="item in siteLinks"
      :key="item.path"
      class="site-link"
      :href="item.path.startsWith('https:') ? item.path : siteRoot + item.path"
      target="_self"
      :aria-current="item.label === 'Docs' ? 'location' : undefined"
      >{{ item.label }}</a
    >
  </nav>
</template>
