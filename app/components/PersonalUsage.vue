<script setup lang="ts">
import { ChartColumn } from '@lucide/vue'
const props = defineProps<{ accountId: string; viewerId: string }>()
const { data, pending, error, refresh } = useDashboardFetch(
  `/api/accounts/${props.accountId}/usage`,
  {
    key: `personal-usage:${props.accountId}:${props.viewerId}`,
  },
)
const metrics = computed(() => {
  const usage = data.value
  if (!usage || usage.viewerId !== props.viewerId) return
  return {
    'Active days': usage.activeDays,
    'Matters created': usage.matters,
    'Documents imported': usage.documents,
    'Bundles built': usage.bundles,
  }
})
</script>

<template>
  <section class="personal-usage" aria-labelledby="personal-usage-title">
    <header class="flex flex-wrap items-center justify-between gap-2">
      <h2 id="personal-usage-title" class="title-3">
        <ChartColumn :size="20" aria-hidden="true" />Your desktop activity
      </h2>
      <span class="body-6">Last 30 days · IST</span>
    </header>
    <div aria-live="polite">
      <p v-if="pending" class="body-6">Loading activity…</p>
      <p v-else-if="error || !metrics" class="body-6">
        Couldn’t load your activity.
        <button type="button" class="ui-action-link" @click="refresh()">Try again</button>
      </p>
      <p v-else-if="!metrics['Active days']" class="body-6">
        No desktop activity reported for you in this workspace in the last 30 days.
      </p>
      <template v-else>
        <dl>
          <div v-for="(count, label) in metrics" :key="label">
            <dt class="body-6">{{ label }}</dt>
            <dd>{{ count.toLocaleString('en-IN') }}</dd>
          </div>
        </dl>
        <p class="body-6">Includes only activity reported by your computers in this workspace.</p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.personal-usage {
  container-type: inline-size;
}
header {
  margin-bottom: 1rem;
}
.body-6 {
  color: var(--text-muted);
}
dl {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1rem;
  margin-bottom: 1rem;
}
dl div {
  display: grid;
  grid-template-rows: subgrid;
  grid-row: span 2;
  overflow-wrap: anywhere;
  gap: 0.25rem;
}
dl div + div {
  border-inline-start: 1px solid var(--border);
  padding-inline-start: 1rem;
}
dd {
  color: var(--text);
  letter-spacing: var(--heading-tracking);
  font-size: var(--type-24);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
@container (max-width: 40rem) {
  dl {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  dl div:nth-child(odd) {
    border: 0;
    padding: 0;
  }
}
</style>
