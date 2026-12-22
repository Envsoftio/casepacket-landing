<script setup lang="ts">
defineProps<{ loading?: boolean; pending?: boolean; customer?: boolean }>()
</script>

<template>
  <div class="portal-async-content" :aria-busy="loading || pending">
    <Transition name="portal-result">
      <div
        v-if="loading"
        key="loading"
        class="portal-content"
        :class="{ 'customer-content': customer }"
        role="status"
      >
        <p class="body-6 text-casepacket-muted">Loading…</p>
        <div class="portal-loading-shape" aria-hidden="true">
          <div class="portal-loading-line" />
          <div class="portal-loading-line" />
          <div class="portal-loading-panel" />
        </div>
      </div>
      <div v-else key="content" class="portal-loaded-content" :class="{ 'is-refreshing': pending }">
        <slot />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.portal-async-content {
  position: relative;
}
.portal-loaded-content {
  position: relative;
}
.portal-loaded-content.is-refreshing::before {
  content: '';
  position: absolute;
  inset: 0 var(--portal-gutter) auto;
  height: 3px;
  background: var(--brand);
  animation: portal-pending 1s ease-in-out infinite alternate;
}
@keyframes portal-pending {
  from {
    opacity: 0.3;
  }
  to {
    opacity: 1;
  }
}
.portal-result-enter-active {
  transition:
    opacity var(--motion-standard) var(--ease-out),
    transform var(--motion-standard) var(--ease-out);
}
.portal-result-leave-active {
  position: absolute;
  inset: 0;
  pointer-events: none;
  transition: opacity var(--motion-instant) var(--ease-out);
}
.portal-result-enter-from {
  opacity: 0;
  transform: translateY(var(--motion-step));
}
.portal-result-leave-to {
  opacity: 0;
}
.portal-loading-shape {
  display: grid;
  gap: 16px;
  margin-top: 24px;
}
.portal-loading-line,
.portal-loading-panel {
  border-radius: 8px;
  background: var(--chip);
}
.portal-loading-line {
  height: 16px;
  width: 40%;
}
.portal-loading-line + .portal-loading-line {
  width: 65%;
}
.portal-loading-panel {
  height: 160px;
}
@media (prefers-reduced-motion: reduce) {
  .portal-loaded-content.is-refreshing::before {
    animation: none;
  }
  .portal-result-enter-active,
  .portal-result-leave-active {
    transition: none;
  }
  .portal-result-enter-from {
    transform: none;
  }
}
</style>
