<script setup lang="ts">
const props = defineProps<{ start: number; end: number }>()
const emit = defineEmits<{ expired: [] }>()
const now = ref<number>()
const elapsed = computed(() => {
  const duration = props.end - props.start
  if (!now.value || duration <= 0) return 0
  return Math.max(0, Math.min(1, (now.value - props.start) / duration))
})
let timer: ReturnType<typeof setInterval>
onMounted(() => {
  now.value = Date.now()
  timer = setInterval(() => {
    now.value = Date.now()
    if (now.value >= props.end) {
      clearInterval(timer)
      emit('expired')
    }
  }, 60000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>
<template>
  <div class="trial-period">
    <div class="trial-track" aria-hidden="true">
      <span :style="{ width: elapsed * 100 + '%' }" />
    </div>
    <dl>
      <div>
        <dt>Trial started</dt>
        <dd>
          <NuxtTime time-zone="Asia/Kolkata" locale="en-IN" :datetime="start" date-style="medium" />
        </dd>
      </div>
      <div>
        <dt>Full access ends</dt>
        <dd>
          <NuxtTime
            time-zone="Asia/Kolkata"
            locale="en-IN"
            :datetime="end"
            date-style="medium"
            time-style="short"
          />
          IST
        </dd>
      </div>
    </dl>
  </div>
</template>
<style scoped>
.trial-period {
  margin-top: 24px;
}
.trial-track {
  height: 5px;
  background: var(--border);
  border-radius: 4px;
  overflow: hidden;
}
.trial-track span {
  display: block;
  background: var(--success);
  height: 100%;
  border-radius: inherit;
}
dl {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
}
dl div:last-child {
  text-align: end;
}
dt {
  color: var(--text-muted);
  font-size: var(--type-13);
}
dd {
  font-weight: 600;
  margin-top: 2px;
  text-wrap: balance;
}
@media (max-width: 480px) {
  dd {
    font-size: var(--type-13);
  }
}
</style>
