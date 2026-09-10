<script setup lang="ts">
import DefaultTheme from 'vitepress/theme'

const { Layout } = DefaultTheme
</script>

<template>
  <Layout>
    <template #nav-bar-content-after>
      <a class="product-demo-link" href="/gallery/">Product demo</a>
    </template>
    <template #nav-screen-content-after>
      <a class="product-demo-link product-demo-link-mobile" href="/gallery/">
        Open product demo
      </a>
    </template>
  </Layout>
</template>
