<script setup lang="ts">
import { ArrowRight, LockKeyhole, Mail } from '@lucide/vue'
import { FormRoot } from 'reka-ui'
import { authClient, desktopSignInClient, emailVerificationStorageKey } from '~~/lib/auth-client'
import { authReturnTo, authSwitchQuery } from '~/utils/auth-return-to'
import { openDesktop } from '~/utils/open-desktop'

definePageMeta({
  layout: 'account-access',
  viewTransition: false,
  scrollToTop: (_to, from) => from.meta.layout !== 'account-access',
})
usePrivatePageSeo('Sign in', 'Sign in to your CasePacket account.')
const route = useRoute()
const email = ref('')
const password = ref('')
const busy = ref(false)
const error = ref('')
const returnTo = computed(() => authReturnTo(route.query.returnTo))
const signUpQuery = computed(() => authSwitchQuery(route.query))

const { data: desktopRequest, pending: checkingDesktop } = await useFetch(
  '/api/portal/desktop-sign-in',
  { query: computed(() => route.query), immediate: Boolean(route.query.sig) },
)
const desktop = computed(() => {
  const request = desktopRequest.value?.desktop
  return request?.freshLogin ? request : null
})

async function submit() {
  busy.value = true
  error.value = ''
  try {
    const request = desktop.value
    const signIn = request ? desktopSignInClient : authClient
    const address = email.value.trim()
    const result = await signIn.signIn.email({ email: address, password: password.value })
    if (result.error) {
      if (result.error.code === 'EMAIL_NOT_VERIFIED') {
        localStorage.setItem(
          emailVerificationStorageKey,
          JSON.stringify({
            email: address.toLowerCase(),
            query: signUpQuery.value,
            sentAt: Date.now(),
            fromSignIn: true,
          }),
        )
        await navigateTo('/verify-email')
        return
      }
      error.value =
        result.error.message || 'We could not sign you in. Check your details and try again.'
      return
    }
    if (request) {
      if (!result.data?.url) throw new Error('Missing desktop sign-in continuation')
      await openDesktop(request, result.data.url)
      return
    }
    if (!result.data?.redirect && !route.query.sig) await navigateTo(returnTo.value || '/portal')
  } catch {
    error.value = desktop.value
      ? 'We could not open CasePacket. Return to the desktop app and start sign-in again.'
      : 'Sign-in is temporarily unavailable. Please try again.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="panel-content">
    <h1 id="account-heading" tabindex="-1">Welcome back.</h1>
    <p class="subtitle">
      {{
        desktop
          ? 'Sign in with your dashboard account to open the CasePacket desktop app.'
          : 'Sign in to continue preparing, organizing, and managing your legal documents.'
      }}
    </p>
    <FormRoot class="signin-form" method="post" @submit.prevent="submit">
      <PortalAuthField
        id="email"
        v-model="email"
        label="Email address"
        name="email"
        type="email"
        autocomplete="username"
        inputmode="email"
        spellcheck="false"
        required
      >
        <template #icon><Mail :size="18" /></template>
      </PortalAuthField>
      <PortalAuthField
        id="password"
        v-model="password"
        label="Password"
        name="password"
        type="password"
        autocomplete="current-password"
        required
      >
        <NuxtLink class="portal-link ui-data-link" to="/forgot-password" prefetch-on="interaction"
          >Forgot password?</NuxtLink
        >
        <template #icon><LockKeyhole :size="18" /></template>
      </PortalAuthField>
      <p v-if="error" role="alert" class="portal-error">{{ error }}</p>
      <button
        class="primary"
        type="submit"
        :disabled="busy || (Boolean(route.query.sig) && checkingDesktop)"
        :aria-busy="busy"
      >
        {{ busy ? 'Signing in…' : 'Sign in' }}
        <ArrowRight v-if="!busy" :size="17" aria-hidden="true" />
      </button>
    </FormRoot>
    <p class="switch">
      New to CasePacket?
      <NuxtLink class="portal-link ui-data-link" :to="{ path: '/sign-up', query: signUpQuery }">
        Create an account
      </NuxtLink>
    </p>
  </div>
</template>
