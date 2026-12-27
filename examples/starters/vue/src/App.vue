<script setup lang="ts">
import { ref } from 'vue'
import { Graph } from '@graphspotlight/vue'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { describe, graph } from './graph'

// The layout runs again only when its options change.
const layout = createHierarchicalLayout({ nodeSpacing: 100 })
const fit = { padding: 32, extent: 'rendered' } as const
const details = ref(describe([]))
</script>

<template>
  <!-- The graph needs a height. Without one it stays blank. -->
  <Graph
    style="height: 70vh"
    :graph="graph"
    :layout="layout"
    :fit-to-view-on-layout="fit"
    aria-label="Service map"
    @selection-change="
      ({ selectedNodeIds }) => (details = describe(selectedNodeIds))
    "
  />
  <p aria-live="polite">{{ details }}</p>
</template>
