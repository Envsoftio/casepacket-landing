<script setup lang="ts">
import { authClient } from '~~/lib/auth-client'
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('CasePacket invitation', 'Review your invitation to a CasePacket workspace.')
const route = useRoute()
const token = computed(() => String(route.params.token))
const { data, error, pending, refresh } = await useFetch(
  () => `/api/membership/invitation-preview/${token.value}`,
)
const { data: session, refresh: refreshSession } = await useFetch<{
  user: { email: string; emailVerified: boolean }
} | null>('/api/auth/get-session')
const invitationPath = computed(() => `/invite/${token.value}`)
const returnQuery = computed(() => ({ returnTo: invitationPath.value }))
const mismatch = computed(
  () =>
    data.value?.email &&
    session.value &&
    session.value.user.email.toLowerCase() !== data.value.email.toLowerCase(),
)
const maskedEmail = computed(() => {
  const [local, domain] = data.value?.email?.split('@') || []
  return local && domain ? `${Array.from(local)[0]}•••@${domain}` : ''
})
const busy = ref(false)
const issue = ref('')
const signedOutActions = ref<HTMLElement>()

async function switchAccount() {
  busy.value = true
  issue.value = ''
  try {
    const result = await authClient.signOut()
    if (result.error) throw new Error('Sign-out failed')
    await refreshNuxtData('portal-context')
    await refreshSession()
    // Stay on the invitation, which now offers to create an account or sign in with the invited email.
    await nextTick()
    signedOutActions.value?.querySelector<HTMLElement>('a')?.focus()
  } catch {
    issue.value = 'We could not sign you out. Try again.'
  } finally {
    busy.value = false
  }
}

async function openWorkspace() {
  if (busy.value) return
  busy.value = true
  issue.value = ''
  const endpoint = `/api/membership/invitations/${token.value}`
  try {
    const result = await $fetch<{ accountId: string }>(endpoint, {
      method: data.value?.status === 'accepted' ? 'GET' : 'POST',
    })
    await refreshNuxtData('portal-context')
    await navigateTo(`/a/${result.accountId}/overview`, { replace: true })
  } catch (cause) {
    issue.value = parseApiError(cause).text
    await refresh()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <PortalAuthShell>
    <h1 class="portal-auth-title">
      {{
        data && data.status !== 'pending'
          ? 'Workspace invitation'
          : data?.type === 'transfer'
            ? 'Accept ownership'
            : 'Join your team'
      }}
    </h1>
    <p v-if="pending" class="mt-6" role="status">Checking invitation…</p>
    <p v-else-if="!data" class="portal-error mt-6" role="alert">
      {{
        error?.statusCode === 404
          ? 'This invitation is unavailable. Ask the sender for a new invitation.'
          : parseApiError(error).text
      }}
    </p>
    <template v-else>
      <p v-if="data.status === 'accepted'" class="portal-auth-intro">
        This invitation has already been accepted. Use the account that accepted it to open the
        workspace.
      </p>
      <p v-else-if="data.status === 'pending'" class="portal-auth-intro">
        <template v-if="data.type === 'transfer'">
          {{ data.inviterName }} invited you to become the owner of {{ data.firmName }} on
          CasePacket.
        </template>
        <template v-else
          >{{ data.inviterName }} invited you to join {{ data.firmName }} on CasePacket.</template
        >
      </p>
      <p v-if="issue" class="portal-error mt-5" role="alert">{{ issue }}</p>
      <p
        v-if="!['pending', 'accepted'].includes(data.status)"
        class="portal-error mt-6"
        role="alert"
      >
        This invitation is {{ data.status === 'expired' ? 'expired' : 'no longer available' }}. Ask
        the sender for a new invitation.
      </p>
      <div v-else-if="mismatch" class="mt-6 space-y-4">
        <p>This invitation was sent to {{ maskedEmail }}.</p>
        <button
          class="ui-button ui-button--primary auth-submit"
          :disabled="busy"
          @click="switchAccount"
        >
          Sign out and use that email
        </button>
      </div>
      <div
        v-else-if="!session?.user.emailVerified"
        ref="signedOutActions"
        class="mt-6 flex flex-wrap items-center gap-4"
      >
        <NuxtLink
          v-if="data.type === 'member' && data.status === 'pending'"
          class="ui-button ui-button--primary auth-submit"
          :to="{ path: '/sign-up', query: returnQuery }"
        >
          Create account and join
        </NuxtLink>
        <NuxtLink
          :class="
            data.type === 'transfer' ? 'ui-button ui-button--primary auth-submit' : 'ui-action-link'
          "
          :to="{ path: '/sign-in', query: returnQuery }"
        >
          {{
            data.type === 'transfer' || data.status === 'accepted'
              ? 'Sign in'
              : 'I already have an account'
          }}
        </NuxtLink>
      </div>
      <div v-else class="mt-6 space-y-4">
        <p v-if="data.type === 'transfer' && data.status === 'pending'">
          You become owner when you accept. The current owner becomes an admin.
        </p>
        <button
          class="ui-button ui-button--primary auth-submit"
          :disabled="busy"
          @click="openWorkspace"
        >
          {{
            busy
              ? 'Opening workspace…'
              : data.status === 'accepted'
                ? 'Open workspace'
                : 'Accept invitation'
          }}
        </button>
        <button
          v-if="data.status === 'accepted'"
          class="ui-action-link"
          :disabled="busy"
          @click="switchAccount"
        >
          Sign out and use a different account
        </button>
      </div>
    </template>
  </PortalAuthShell>
</template>
