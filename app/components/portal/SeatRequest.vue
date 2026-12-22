<script setup lang="ts">
import { Copy } from '@lucide/vue'

const props = defineProps<{ account: { id: string; name: string }; email?: string }>()
const request = computed(
  () =>
    `Please assign a CasePacket licence seat to ${props.email || 'my account'} in “${props.account.name}”.`,
)
const result = ref<'copied' | 'manual'>()
watch(request, () => {
  result.value = undefined
})

async function copyRequest() {
  try {
    await navigator.clipboard.writeText(request.value)
    result.value = 'copied'
  } catch {
    result.value = 'manual'
  }
}
</script>

<template>
  <div class="grid justify-items-start gap-2 body-6 wrap-anywhere">
    <button
      type="button"
      class="dashboard-download button-sm ui-button--primary"
      @click="copyRequest"
    >
      <Copy :size="18" aria-hidden="true" />
      Copy seat request
    </button>
    <p v-if="result === 'copied'" role="status">
      Copied. Paste it into a message to your owner or administrator.
    </p>
    <div v-else-if="result === 'manual'" role="status">
      <p>Select and copy this message to send it yourself.</p>
      <p class="mt-2 select-all">{{ request }}</p>
    </div>
    <NuxtLink :to="`/a/${account.id}/tickets`" class="ui-action-link"
      >Contact CasePacket support</NuxtLink
    >
  </div>
</template>
