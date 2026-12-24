<script setup lang="ts">
import { ArrowRight, LockKeyhole } from '@lucide/vue'
import { FormRoot } from 'reka-ui'
import { authClient } from '~~/lib/auth-client'
definePageMeta({ layout: 'account-access', viewTransition: false })
usePrivatePageSeo('Choose password', 'Set a new password for your CasePacket account.')
const token = String(useRoute().query.token || '')
const password = ref('')
const busy = ref(false)
const error = ref('')
const done = ref(false)
async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await authClient.resetPassword({ newPassword: password.value, token })
    if (result.error) error.value = 'This link could not be used. Request a new one.'
    else done.value = true
  } catch {
    error.value =
      'The result could not be confirmed. Try signing in with your new password before requesting another link.'
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <div class="panel-content">
    <h1 id="account-heading" tabindex="-1">Choose a new password</h1>
    <p v-if="!token" role="alert" class="portal-error mt-7">
      This reset link is incomplete. Request a new link.
    </p>
    <p v-else-if="done" role="status" class="account-message mt-7">
      Your password has been changed.
      <NuxtLink class="ui-prose-link" to="/sign-in">Sign in</NuxtLink>.
    </p>
    <FormRoot v-else class="signin-form" method="post" @submit.prevent="submit">
      <PortalAuthField
        id="password"
        v-model="password"
        label="New password"
        type="password"
        autocomplete="new-password"
        minlength="8"
        required
      >
        <template #icon><LockKeyhole :size="18" /></template>
      </PortalAuthField>
      <p v-if="error" role="alert" class="portal-error">{{ error }}</p>
      <button class="primary" type="submit" :disabled="busy">
        {{ busy ? 'Saving…' : 'Save new password' }}
        <ArrowRight v-if="!busy" aria-hidden="true" />
      </button>
    </FormRoot>
    <NuxtLink class="portal-link ui-data-link mt-6 inline-block text-sm" to="/forgot-password"
      >Request another link</NuxtLink
    >
  </div>
</template>
