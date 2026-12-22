<script setup lang="ts">
defineProps<{ pending: boolean; label: string; busyLabel: string }>()
</script>

<template>
  <!-- Size to both labels so a fast response never moves the button or its neighbours. -->
  <span class="pending-label">
    <span :class="{ invisible: pending }">{{ label }}</span>
    <span :class="{ invisible: !pending }">{{ busyLabel }}</span>
  </span>
</template>

<style scoped>
.pending-label {
  display: inline-grid;
}
.pending-label > span {
  grid-area: 1 / 1;
}
</style>
