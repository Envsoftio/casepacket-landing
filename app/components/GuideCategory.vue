<script setup lang="ts">
import { guideListingPath } from '~~/shared/guide-listings'
import type { GuideSummary } from '~~/shared/guides'

defineProps<{ guide: GuideSummary }>()
</script>

<template>
  <p v-if="guide.category" class="guide-topic">
    <NuxtLink
      class="ui-data-link"
      v-if="guide.categorySlug"
      :to="guideListingPath({ category: guide.categorySlug })"
      no-prefetch
      ><span class="sr-only">Category · </span>{{ guide.category }}</NuxtLink
    >
    <template v-else>{{ guide.category }}</template>
  </p>
</template>
