<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
defineProps<{
  title: string
  description: string
  layout?: 'stack' | 'center'
  topic?: string
  link?: string
  linkLabel?: string
}>()
</script>

<template>
  <header class="section-heading" :class="layout" data-reveal>
    <div v-if="topic" class="feature-copy">
      <p class="feature-kicker" data-reveal-item>{{ topic }}</p>
      <h2 data-reveal-item>{{ title }}</h2>
      <p class="section-description" data-reveal-item>{{ description }}</p>
      <a
        v-if="link && linkLabel"
        :href="link"
        data-public-feature-link
        class="ui-action-link feature-link feature-transition"
        :style="{ '--feature-name': 'feature-' + link.split('/')[1] }"
        data-reveal-item
      >
        {{ linkLabel }}
        <ArrowRight :size="16" aria-hidden="true" data-draw />
      </a>
    </div>
    <template v-else>
      <h2>{{ title }}</h2>
      <p class="section-description">{{ description }}</p>
    </template>
  </header>
</template>
