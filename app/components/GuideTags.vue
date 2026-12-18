<script setup lang="ts">
import type { GuideTerm } from '~~/shared/guides'

defineProps<{ tags?: GuideTerm[] }>()
</script>

<template>
  <ul v-if="tags?.length" class="guide-tags" aria-label="Topics">
    <li v-for="tag in tags" :key="tag.slug">
      <NuxtLink
        class="ui-data-link"
        :to="{ path: '/guides/', query: { tag: tag.slug } }"
        no-prefetch
        >{{ tag.name }}</NuxtLink
      >
    </li>
  </ul>
</template>
