<script setup lang="ts">
import { ArrowRight, Check, Mail } from '@lucide/vue'
import { authClient } from '~~/lib/auth-client'
definePageMeta({ layout: 'account-access', viewTransition: false })
if (import.meta.server) useResponseHeader('Cache-Control').value = 'private, no-store'
usePrivatePageSeo(
  'Connect desktop app',
  'Review the desktop app’s request to connect to your CasePacket account.',
)
const route = useRoute()
const { data: request, error: loadError } = await useFetch('/api/portal/oauth-request', {
  query: route.query,
})
const permissions = computed(() => {
  const labels: Record<string, string> = {
    openid: 'Confirm your identity',
    profile: 'Your name',
    email: 'Your email address',
    offline_access: 'Stay signed in until you disconnect',
  }
  const scopes = request.value?.scope?.trim().split(/\s+/).filter(Boolean) || []
  return scopes.length ? scopes.map((scope) => labels[scope] || scope) : ['Confirm your identity']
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
  try {
    const result = await authClient.oauth2.consent({ accept })
    if (result.error) throw new Error('Consent failed')
  } catch {
    actionError.value =
      'We could not complete this request. Return to the desktop app and start again.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="panel-content">
    <h1 id="account-heading" tabindex="-1">Connect desktop app</h1>
    <template v-if="loadError?.statusCode === 403">
      <p role="alert" class="portal-error mt-6">
        Use a verified customer account to connect the desktop app. Staff accounts can’t connect.
      </p>
      <p class="subtitle">Switching accounts signs you out of the portal in this browser.</p>
      <button type="button" class="portal-link" :disabled="busy" @click="switchAccount">
        Switch account
      </button>
      <p v-if="actionError" role="alert" class="portal-error mt-5">{{ actionError }}</p>
    </template>
    <p v-else-if="loadError" role="alert" class="portal-error mt-6">
      The connection request is unavailable or has expired. Return to the desktop app and start
      again.
    </p>
    <template v-else-if="request">
      <p class="subtitle">Continue only if you started this request in {{ request.clientName }}.</p>
      <div class="identity">
        <div class="flex flex-wrap items-baseline justify-between gap-x-3">
          <span class="portal-label">Signed in as</span>
          <button type="button" class="portal-link" :disabled="busy" @click="switchAccount">
            Switch account
          </button>
        </div>
        <div class="address">
          <Mail aria-hidden="true" />
          <strong class="wrap-anywhere font-semibold">{{ request.accountEmail }}</strong>
        </div>
      </div>
      <div class="permissions">
        <h2 class="portal-label">Requested access</h2>
        <ul>
          <li v-for="(permission, index) in permissions" :key="index">
            <Check aria-hidden="true" />{{ permission }}
          </li>
        </ul>
      </div>
      <p v-if="actionError" role="alert" class="portal-error mt-5">{{ actionError }}</p>
      <div class="actions">
        <button type="button" class="deny" :disabled="busy" @click="decide(false)">Deny</button>
        <button type="button" class="primary" :disabled="busy" @click="decide(true)">
          Connect app <ArrowRight aria-hidden="true" />
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.identity,
.permissions,
.actions {
  margin-top: var(--account-spacing);
  text-align: start;
  font-size: 13px;
  line-height: 1.5;
}
.identity button {
  min-height: 32px;
}
.identity button:hover:enabled {
  color: var(--text);
}
.address,
li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  overflow-wrap: anywhere;
}
.address {
  margin-top: 4px;
  font-size: 14px;
}
.permissions {
  border-top: 1px solid var(--edge);
  padding-top: var(--account-spacing);
}
ul {
  display: grid;
  gap: 8px;
  margin-top: 12px;
  color: var(--soft);
}
.identity svg,
.permissions svg {
  width: 18px;
  height: 18px;
  margin-top: 1px;
  color: var(--accent);
}
.actions {
  display: grid;
  grid-template-columns: 1fr 2fr;
  gap: 12px;
}
.deny {
  border: 1px solid var(--edge);
  border-radius: 100px;
  font-size: 14px;
  font-weight: 600;
}
.deny:hover:enabled {
  background: var(--hover);
}
.deny:disabled {
  opacity: 0.65;
}
</style>
