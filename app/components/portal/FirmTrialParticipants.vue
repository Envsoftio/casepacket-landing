<script setup lang="ts">
import { CalendarDays } from '@lucide/vue'
defineProps<{
  summary: {
    daysLeft: number | null
    participants: { id: string; name: string }[]
  }
}>()
</script>

<template>
  <section class="dashboard-management space-y-2">
    <h2 class="title-3"><CalendarDays :size="20" aria-hidden="true" />Workspace trial</h2>
    <p v-if="summary.daysLeft === null" class="body-6">
      A team member starts the trial by activating it in the desktop app.
    </p>
    <p v-else class="body-6">
      {{
        summary.daysLeft === 0
          ? 'Trial ended'
          : summary.daysLeft === 1
            ? '1 day left'
            : `${summary.daysLeft} days left`
      }}
    </p>
    <ul v-if="summary.participants.length" class="body-6 list-disc pl-5">
      <li v-for="participant in summary.participants" :key="participant.id">
        {{ participant.name }}
      </li>
    </ul>
    <p v-else-if="summary.daysLeft !== null" class="body-6">No current participants.</p>
  </section>
</template>
