<script setup lang="ts">
defineProps<{ value: number }>()
</script>

<template>
  <!-- Keep the counter mounted so refreshing a total never restarts at zero. -->
  <span class="metric-count"
    ><span>{{ value }}</span
    ><span
      v-if="Number.isSafeInteger(value) && value > 0 && value < 1000"
      aria-hidden="true"
      :style="{ '--metric-end': value }"
  /></span>
</template>

<style>
@property --metric-frame {
  syntax: '<integer>';
  inherits: false;
  initial-value: 0;
}
.metric-count {
  position: relative;
  font-variant-numeric: tabular-nums;
}
.metric-count > [aria-hidden] {
  display: none;
}
@supports selector(:has(*)) {
  @media (prefers-reduced-motion: no-preference) {
    /* The real value reserves space and remains the only accessible text. */
    .metric-count:has(> [aria-hidden]) > :first-child {
      animation: metric-hide var(--motion-page) steps(1);
    }
    .metric-count > [aria-hidden] {
      display: block;
      position: absolute;
      inset: 0;
      text-align: end;
      pointer-events: none;
      visibility: hidden;
      counter-reset: frame var(--metric-frame);
      animation: metric-rise var(--motion-page) var(--motion-out);
    }
    .metric-count > [aria-hidden]::after {
      content: counter(frame);
    }
  }
}
@keyframes metric-hide {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes metric-rise {
  from {
    --metric-frame: 0;
    visibility: visible;
  }
  to {
    --metric-frame: var(--metric-end);
    visibility: visible;
  }
}
</style>
