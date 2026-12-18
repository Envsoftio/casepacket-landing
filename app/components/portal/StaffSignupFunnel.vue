<script setup lang="ts">
const props = defineProps<{
  counts: {
    signedUp: number
    verified: number
    desktopSignIn: number
    trialStarted: number
    paid: number
  }
}>()

const steps = computed(() => {
  const values = [
    { label: 'Signed up', count: props.counts.signedUp },
    { label: 'Email confirmed', count: props.counts.verified },
    { label: 'Desktop grant on record', count: props.counts.desktopSignIn },
    { label: 'Trial started', count: props.counts.trialStarted },
    { label: 'Paid', count: props.counts.paid },
  ]
  const peak = Math.max(1, ...values.map(({ count }) => count))
  return values.map((step, index) => {
    const previous = values[index - 1]
    const difference = previous?.count
      ? Math.round(((step.count - previous.count) / previous.count) * 100)
      : null
    return { ...step, difference, previousLabel: previous?.label, width: (step.count / peak) * 100 }
  })
})
</script>

<template>
  <dl class="staff-funnel">
    <div v-for="step in steps" :key="step.label" class="staff-funnel-entry">
      <dt>{{ step.label }}</dt>
      <dd class="font-semibold tabular-nums">{{ step.count }}</dd>
      <dd class="staff-funnel-track" aria-hidden="true">
        <span :style="{ width: step.width + '%' }" />
      </dd>
      <dd v-if="step.difference !== null" class="col-span-2 text-xs text-casepacket-muted">
        {{
          step.difference === 0
            ? 'About the same as'
            : `${Math.abs(step.difference)}% ${step.difference < 0 ? 'fewer' : 'more'} than`
        }}
        “{{ step.previousLabel }}”
      </dd>
    </div>
  </dl>
</template>
