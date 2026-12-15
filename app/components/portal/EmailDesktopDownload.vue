<script setup lang="ts">
const props = defineProps<{ accountId: string }>()
const busy = ref(false)
const sent = ref(false)
const error = ref('')
async function send() {
  busy.value = true
  sent.value = false
  error.value = ''
  try {
    await $fetch(`/api/accounts/${encodeURIComponent(props.accountId)}/download-link-email`, {
      method: 'POST',
    })
    sent.value = true
  } catch (cause) {
    const problem = parseApiError(cause)
    error.value =
      problem.status === 429
        ? 'You’ve requested three download links today. Try again tomorrow.'
        : problem.text
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="space-y-2 text-sm sm:hidden">
    <p>Send the download page to your email and open it on your computer.</p>
    <button type="button" class="portal-link" :disabled="busy" @click="send">
      {{ busy ? 'Sending…' : 'Email me the download link' }}
    </button>
    <p v-if="sent" class="portal-notice" role="status">We emailed you the download link.</p>
    <p v-if="error" class="portal-error" role="alert">{{ error }}</p>
  </div>
</template>
