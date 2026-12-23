<script setup lang="ts">
import { Building2, UserRound, ChevronDown, ChevronRight } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'
definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo(
  'Manage workspaces',
  'View and switch between your personal and chamber or firm accounts.',
)
const {
  data,
  refresh,
  error: loadError,
  pending,
} = useDashboardFetch('/api/portal/context', { key: 'portal-context' })
const name = ref('')
const busy = ref(false)
const error = ref('')
const uncertain = ref(false)
async function checkAccounts() {
  await refresh()
  if (!loadError.value) {
    uncertain.value = false
    error.value = ''
  }
}
async function createOrganisation() {
  name.value = name.value.trim()
  if (name.value.length < 2) {
    error.value = 'Enter a chamber or firm name with at least two characters.'
    return
  }
  busy.value = true
  error.value = ''
  uncertain.value = false
  const existingIds = new Set(data.value?.accounts.map((account) => account.id) || [])
  try {
    const result = await $fetch<{ accountId: string }>('/api/membership/organisations', {
      method: 'POST',
      body: { name: name.value },
    })
    await refresh()
    await navigateTo(`/a/${result.accountId}/overview`)
  } catch (cause) {
    const problem = parseApiError(cause)
    if (problem.ambiguous) {
      try {
        await refresh()
      } catch {
        /* Keep the action blocked until state is known. */
      }
      const matching =
        data.value?.accounts.filter(
          (account) =>
            account.accountType === 'organisation' &&
            account.name === name.value &&
            !existingIds.has(account.id),
        ) || []
      if (matching.length === 1) {
        await navigateTo(`/a/${matching[0]!.id}/overview`)
        return
      }
      uncertain.value = true
      error.value = `${problem.text} Check your accounts before creating another chamber or firm workspace.`
    } else error.value = problem.text
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <NuxtLayout
    :loading="!data && !loadError"
    :pending="pending"
    name="portal"
    title="Manage workspaces"
    :description="
      data?.accounts.length
        ? 'Open your personal, chamber or firm workspace.'
        : 'Open the invitation sent to your email to join your chamber or firm.'
    "
  >
    <div v-if="data && !data.isStaff" class="portal-content customer-content customer-page">
      <div class="workspace-manager customer-workspaces">
        <div v-if="data.accounts.length" class="workspace-list customer-workspace-list">
          <NuxtLink
            v-for="account in data.accounts"
            :key="account.id"
            :to="`/a/${account.id}/overview`"
            class="workspace-row"
          >
            <component
              :is="account.accountType === 'personal' ? UserRound : Building2"
              :size="18"
              aria-hidden="true"
            /><span class="workspace-row-label">
              <strong>
                {{ account.accountType === 'personal' ? 'Personal workspace' : account.name }}
              </strong>
              <small v-if="account.accountType === 'organisation'" class="ui-badge ui-status--info">
                {{ account.role.replace('_', ' ') }}
              </small>
            </span>
            <ChevronRight :size="16" aria-hidden="true" />
          </NuxtLink>
        </div>
        <details class="workspace-panel ui-card">
          <summary class="workspace-create-toggle">
            <span>Create a chamber or firm workspace</span>
            <ChevronDown :size="16" aria-hidden="true" />
          </summary>
          <form
            class="workspace-create-form"
            :aria-busy="busy"
            @submit.prevent="createOrganisation"
          >
            <p class="text-casepacket-muted">
              Set up a workspace for your firm and invite colleagues.
            </p>
            <div class="workspace-field">
              <label for="org-name" class="portal-label">Chamber or firm name</label
              ><CasePacketField
                ><input
                  id="org-name"
                  v-model="name"
                  class="portal-input"
                  maxlength="100"
                  minlength="2"
                  required
                  :readonly="busy || uncertain"
                  autocomplete="organization"
              /></CasePacketField>
            </div>
            <p v-if="error" class="portal-error" role="alert">{{ error }}</p>
            <div class="workspace-create-actions">
              <button class="ui-button ui-button--primary" :disabled="busy || uncertain">
                {{ busy ? 'Creating…' : 'Create workspace' }}</button><button
                v-if="uncertain"
                type="button"
                class="ui-button ui-button--secondary"
                @click="checkAccounts"
              >
                Check accounts again
              </button>
            </div>
          </form>
        </details>
      </div>
    </div>
  </NuxtLayout>
</template>
