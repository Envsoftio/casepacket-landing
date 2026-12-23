<script setup lang="ts">
import { Mail } from '@lucide/vue'

const props = defineProps<{
  accountId: string
  email?: string
  sent: boolean
  primary: boolean
  resetAt?: number | null
}>()
const emit = defineEmits<{ sent: [] }>()
const busy = ref(false)
const desktop = ref(false)
const error = ref('')
const blockedUntil = ref(props.resetAt ?? 0)
const resetLabel = ref('')

onMounted(() => {
  const wide = window.matchMedia('(min-width: 1024px)')
  const updateWidth = () => {
    desktop.value = wide.matches
  }
  updateWidth()
  wide.addEventListener('change', updateWidth)
  onBeforeUnmount(() => wide.removeEventListener('change', updateWidth))
  watch(
    () => props.resetAt,
    (value) => {
      if (value) blockedUntil.value = value
    },
  )
  watch(
    blockedUntil,
    (end, _, onCleanup) => {
      const remaining = end - Date.now()
      if (remaining <= 0) {
        blockedUntil.value = 0
        resetLabel.value = ''
        return
      }
      resetLabel.value = new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
      }).format(end)
      const timer = setTimeout(() => {
        blockedUntil.value = 0
      }, remaining)
      onCleanup(() => clearTimeout(timer))
    },
    { immediate: true },
  )
})

async function send() {
  if (busy.value || blockedUntil.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await $fetch(
      `/api/accounts/${encodeURIComponent(props.accountId)}/download-link-email`,
      {
        method: 'POST',
        onResponseError({ response }) {
          const seconds = Number(response.headers.get('retry-after'))
          if (seconds > 0) blockedUntil.value = Date.now() + seconds * 1000
        },
      },
    )
    blockedUntil.value = result.resetAt ?? 0
    emit('sent')
  } catch (cause) {
    const problem = parseApiError(cause)
    if (props.sent)
      error.value = 'We couldn’t send another link. You can still use the previous email.'
    else if (problem.status !== 429 || !blockedUntil.value) error.value = problem.text
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="min-w-0 space-y-2 text-sm wrap-anywhere">
    <p v-if="!sent && !blockedUntil" class="lg:hidden">
      We’ll send the link to {{ email || 'your account email' }}. Open it on your computer to
      install CasePacket.
    </p>
    <p v-if="sent && !error && !busy" class="portal-notice" role="status">
      Link sent to {{ email || 'your account email' }}. Open it on your computer to install
      CasePacket.
    </p>
    <button
      type="button"
      class="dashboard-download button-sm"
      :class="
        !desktop && primary && !sent && !blockedUntil
          ? 'ui-button--primary'
          : 'ui-button--secondary'
      "
      :disabled="busy || !!blockedUntil"
      @click="send"
    >
      <Mail :size="18" aria-hidden="true" />
      {{
        busy
          ? sent
            ? 'Sending another link…'
            : 'Sending…'
          : sent
            ? 'Send again'
            : 'Email me the download link'
      }}
    </button>
    <p v-if="blockedUntil" role="status">
      Daily email limit reached.
      <template v-if="resetLabel">You can request another link on {{ resetLabel }}.</template>
    </p>
    <p v-if="error" class="portal-error" role="alert">{{ error }}</p>
    <div class="lg:hidden">
      <NuxtLink
        :to="`/a/${accountId}/download`"
        class="portal-link inline-flex min-h-11 items-center"
      >
        <span class="sm:hidden">View installation instructions</span>
        <span class="hidden sm:inline">Download and install</span>
      </NuxtLink>
    </div>
  </div>
</template>
