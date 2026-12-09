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
    { label: 'First desktop sign-in recorded', count: props.counts.desktopSignIn },
    { label: 'Trial started', count: props.counts.trialStarted },
    { label: 'Paid', count: props.counts.paid },
  ]
  const peak = Math.max(1, ...values.map(({ count }) => count))
  return values.map((step, index) => {
    const previous = values[index - 1]?.count
    const dropOff = previous ? Math.round(((previous - step.count) / previous) * 100) : null
    return { ...step, dropOff, width: (step.count / peak) * 100 }
  })
})
</script>

<template>
  <dl class="staff-funnel">
    <div v-for="(step, index) in steps" :key="step.label" class="staff-funnel-entry">
      <dt>{{ step.label }}</dt>
      <dd class="font-semibold tabular-nums">{{ step.count }}</dd>
      <dd class="staff-funnel-track" aria-hidden="true">
        <span :style="{ width: step.width + '%' }" />
      </dd>
      <dd v-if="index > 0" class="col-span-2 text-xs text-casepacket-muted">
        {{
          step.dropOff === null
            ? 'No drop-off rate for this step'
            : step.dropOff < 0
              ? `${-step.dropOff}% more than previous step`
              : `${step.dropOff}% drop-off`
        }}
      </dd>
    </div>
  </dl>
</template>
