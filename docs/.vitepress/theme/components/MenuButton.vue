<script setup lang="ts">
defineProps<{ active: boolean }>()
defineEmits<{ (event: 'click'): void }>()
</script>

<template>
  <button
    type="button"
    class="docs-menu-button"
    :aria-expanded="active"
    aria-controls="VPNavScreen"
    @click="$emit('click')"
  >
    <span class="menu-icon" aria-hidden="true" />Menu
  </button>
</template>
