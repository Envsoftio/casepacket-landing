<script setup lang="ts">
import { ArrowRight, Mail } from '@lucide/vue'
import { FormRoot } from 'reka-ui'
import { authClient } from '~~/lib/auth-client'
definePageMeta({ layout: 'account-access', viewTransition: false })
usePrivatePageSeo('Reset password', 'Request a password reset email for your CasePacket account.')
const email = ref('')
const busy = ref(false)
const sent = ref(false)
const error = ref('')
async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await authClient.requestPasswordReset({
      email: email.value.trim(),
      redirectTo: `${window.location.origin}/reset-password`,
    })
    if (result.error) error.value = 'We could not request a reset link. Please try again later.'
    else sent.value = true
  } catch {
    error.value = 'We could not request a reset link. Check your connection and try again.'
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <div class="panel-content">
    <h1 id="account-heading" tabindex="-1">Reset your password</h1>
    <p class="subtitle">Enter your email and we’ll send a reset link if an account exists.</p>
    <p v-if="sent" role="status" class="account-message mt-8">
      If this address has an account, a reset link has been sent.
    </p>
    <FormRoot v-else class="signin-form" method="post" @submit.prevent="submit">
      <PortalAuthField
        id="email"
        v-model="email"
        label="Email address"
        type="email"
        autocomplete="email"
        required
      >
        <template #icon><Mail :size="18" /></template>
      </PortalAuthField>
      <p v-if="error" role="alert" class="portal-error">{{ error }}</p>
      <button class="primary" type="submit" :disabled="busy">
        {{ busy ? 'Requesting…' : 'Send reset link' }}
        <ArrowRight v-if="!busy" aria-hidden="true" />
      </button>
    </FormRoot>
    <NuxtLink class="portal-link ui-data-link mt-6 inline-block text-sm" to="/sign-in"
      >Return to sign in</NuxtLink
    >
  </div>
</template>
