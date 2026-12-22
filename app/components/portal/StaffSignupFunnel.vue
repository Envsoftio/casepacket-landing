<script setup lang="ts">
const props = defineProps<{ days: string; steps: { stage: string; count: number }[] }>()
const total = computed(() => props.steps[0]?.count || 1)
</script>
<template>
  <ol class="staff-funnel">
    <li v-for="step in steps" :key="step.stage">
      <NuxtLink
        :to="{ path: '/internal/customers', query: { stage: step.stage, days } }"
        class="staff-funnel-entry py-1"
      >
        <span class="ui-data-link">{{ step.stage }}</span>
        <span class="font-semibold tabular-nums">{{ step.count }}</span>
        <span class="staff-funnel-track" aria-hidden="true"
          ><span :style="{ width: (100 * step.count) / total + '%' }"
        /></span>
      </NuxtLink>
    </li>
  </ol>
</template>
