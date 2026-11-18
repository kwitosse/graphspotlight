<script setup lang="ts">
import DefaultTheme from 'vitepress/theme'
import { nextTick, onMounted, onUnmounted } from 'vue'

const { Layout } = DefaultTheme

// VitePress 1.6 can activate its search focus trap after focusing the input,
// losing the opening button as its return target. Retain that exact trigger
// and restore it after Escape closes the existing modal and releases its trap.
let searchTrigger: HTMLButtonElement | undefined
let returnFocusTimer: ReturnType<typeof setTimeout> | undefined
function rememberSearchTrigger(event: MouseEvent) {
  if (!(event.target instanceof Element)) return
  const button = event.target.closest<HTMLButtonElement>('#local-search button')
  if (button) searchTrigger = button
}
function returnSearchFocus(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !document.querySelector('.VPLocalSearchBox'))
    return
  const trigger = searchTrigger
  searchTrigger = undefined
  if (!trigger) return
  void nextTick(() => {
    // The trap schedules its own focus restoration; enqueue ours after release.
    returnFocusTimer = setTimeout(() => {
      if (trigger.isConnected && !document.querySelector('.VPLocalSearchBox'))
        trigger.focus()
    }, 0)
  })
}
onMounted(() => {
  document.addEventListener('click', rememberSearchTrigger, true)
  document.addEventListener('keydown', returnSearchFocus, true)
})
onUnmounted(() => {
  document.removeEventListener('click', rememberSearchTrigger, true)
  document.removeEventListener('keydown', returnSearchFocus, true)
  clearTimeout(returnFocusTimer)
})
</script>

<template>
  <Layout>
    <template #nav-bar-content-after>
      <a class="product-demo-link" href="/gallery/" target="_self"
        >Product demo</a
      >
    </template>
    <template #nav-screen-content-after>
      <a
        class="product-demo-link product-demo-link-mobile"
        href="/gallery/"
        target="_self"
      >
        Open product demo
      </a>
    </template>
  </Layout>
</template>
