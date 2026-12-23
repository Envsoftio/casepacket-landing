<script setup lang="ts">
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
    <header class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="personal-usage-title" class="title-3">Your desktop activity</h2>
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
  grid-template-columns: repeat(4, 1fr);
  gap: 1rem;
  margin-bottom: 1rem;
}
dl div {
  display: flex;
  flex-direction: column-reverse;
  justify-content: flex-end;
  gap: 0.25rem;
}
dd {
  color: var(--accent);
  font-size: var(--type-24);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
@container (max-width: 38rem) {
  dl {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
