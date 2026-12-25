<script setup lang="ts">
import { RefreshCw } from '@lucide/vue'
defineProps<{ pending: boolean; periodId: string }>()
defineEmits<{ refresh: [] }>()
const days = defineModel<string>({ required: true })
</script>

<template>
  <div class="staff-report-controls" role="group" aria-label="Report controls">
    <label :for="periodId"
      >Report period
      <select :id="periodId" v-model="days" class="portal-input normal-case!">
        <option v-for="n in [7, 30, 90]" :key="n" :value="String(n)">Last {{ n }} days</option>
      </select>
    </label>
    <slot />
    <button
      type="button"
      class="ui-button ui-button--secondary"
      :aria-busy="pending"
      :disabled="pending"
      @click="$emit('refresh')"
    >
      <RefreshCw :size="16" aria-hidden="true" />
      <PortalPendingLabel :pending="pending" label="Refresh" busy-label="Refreshing…" />
    </button>
    <p role="status" aria-atomic="true"><slot name="updated" /></p>
  </div>
</template>
