<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'

const props = defineProps<{ days: string; steps: { stage: string; count: number }[] }>()
const total = computed(() => props.steps[0]?.count || 1)
</script>
<template>
  <ol class="staff-funnel">
    <li v-for="step in steps" :key="step.stage">
      <NuxtLink
        :to="{ path: '/internal/customers', query: { stage: step.stage, days } }"
        class="staff-funnel-entry"
      >
        <span class="ui-data-link wrap-anywhere">{{ step.stage }}</span>
        <span class="font-semibold tabular-nums">{{ step.count }}</span>
        <ChevronRight :size="16" aria-hidden="true" />
        <span class="staff-funnel-track" aria-hidden="true"
          ><span :style="{ scale: step.count / total + ' 1' }"
        /></span>
      </NuxtLink>
    </li>
  </ol>
</template>
