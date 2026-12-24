<script setup lang="ts">
import { authClient } from '~~/lib/auth-client'
definePageMeta({ layout: false })
if (import.meta.server) useResponseHeader('Cache-Control').value = 'private, no-store'
usePrivatePageSeo(
  'Connect desktop app',
  'Review the desktop app’s request to connect to your CasePacket account.',
)
const route = useRoute()
const { data: request, error: loadError } = await useFetch('/api/portal/oauth-request', {
  query: route.query,
})
const accessDescription = computed(() => {
  const labels: Record<string, string> = {
    openid: 'Confirm your identity',
    profile: 'Your name',
    email: 'Your email address',
    offline_access: 'Stay signed in until you disconnect',
  }
  const scopes = request.value?.scope?.split(/\s+/).filter(Boolean) || []
  return scopes.length
    ? scopes.map((scope) => labels[scope] || scope).join(' · ')
    : 'Confirm your identity'
})
const busy = ref(false)
const actionError = ref('')

async function switchAccount() {
  busy.value = true
  actionError.value = ''
  try {
    const result = await authClient.signOut()
    if (result.error) throw new Error('Sign-out failed')
    // Return to review even if the next account previously approved this app.
    const query = new URLSearchParams({ returnTo: '/consent' + window.location.search })
    window.location.replace(`/sign-in?${query}`)
  } catch {
    actionError.value = 'We could not switch accounts. Please try again.'
    busy.value = false
  }
}

async function decide(accept: boolean) {
  busy.value = true
  actionError.value = ''
  const result = await authClient.oauth2.consent({ accept })
  if (result.error)
    actionError.value =
      'We could not complete this request. Return to the desktop app and start again.'
  busy.value = false
}
</script>
<template>
  <PortalAuthShell>
    <p class="portal-eyebrow">Desktop connection</p>
    <h1 class="portal-auth-title">Review this request</h1>
    <p v-if="loadError" role="alert" class="portal-error mt-7">
      The connection request is unavailable or has expired. Return to the desktop app and start
      again.
    </p>
    <template v-else-if="request">
      <p class="portal-auth-intro">Do you want to connect this app to your CasePacket account?</p>
      <div class="portal-detail mt-8 space-y-4">
        <div>
          <span>App</span><strong>{{ request.clientName }}</strong>
        </div>
        <div>
          <span>Account</span>
          <div class="min-w-0 text-right">
            <strong class="block wrap-anywhere">{{ request.accountEmail }}</strong>
            <button
              type="button"
              class="portal-link mt-1 underline underline-offset-2 disabled:opacity-50"
              :disabled="busy"
              @click="switchAccount"
            >
              Switch account
            </button>
          </div>
        </div>
        <div>
          <span>Requested access</span><strong>{{ accessDescription }}</strong>
        </div>
      </div>
      <p class="mt-6 text-sm leading-6 text-casepacket-muted">
        Continue only if you started this request in the CasePacket desktop app.
      </p>
      <p v-if="actionError" role="alert" class="portal-error mt-5">{{ actionError }}</p>
      <div class="mt-8 flex gap-3">
        <button class="ui-button ui-button--primary flex-1" :disabled="busy" @click="decide(true)">
          Connect app</button
        ><button
          class="ui-button ui-button--secondary flex-1"
          :disabled="busy"
          @click="decide(false)"
        >
          Deny
        </button>
      </div>
    </template>
  </PortalAuthShell>
</template>
