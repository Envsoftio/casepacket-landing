<script setup lang="ts">
import { ArrowRight, LockKeyhole, Mail } from '@lucide/vue'
import { FormRoot } from 'reka-ui'
import { authClient, desktopSignInClient } from '~~/lib/auth-client'
import { authReturnTo } from '~/utils/auth-return-to'
import { openDesktop } from '~/utils/open-desktop'

definePageMeta({ layout: false })
usePrivatePageSeo('Sign in', 'Sign in to your CasePacket account.')
const route = useRoute()
const email = ref('')
const password = ref('')
const busy = ref(false)
const error = ref('')
const returnTo = computed(() => authReturnTo(route.query.returnTo))
const signUpQuery = computed(() => (route.query.sig ? route.query : { returnTo: returnTo.value }))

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
    const result = await signIn.signIn.email({
      email: email.value.trim(),
      password: password.value,
    })
    if (result.error) {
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
  <PortalAuthShell>
    <p class="portal-eyebrow">Your legal workspace</p>
    <h1 id="sign-in-heading" class="portal-auth-title">Welcome back.</h1>
    <p class="portal-auth-intro">
      {{
        desktop
          ? 'Sign in with your dashboard account to open the CasePacket desktop app.'
          : 'Sign in to continue preparing, organizing, and managing your legal documents.'
      }}
    </p>
    <FormRoot class="auth-form" method="post" @submit.prevent="submit">
      <PortalAuthField
        id="email"
        v-model="email"
        label="Email address"
        name="email"
        type="email"
        autocomplete="username"
        inputmode="email"
        spellcheck="false"
        placeholder="name@lawfirm.com"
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
        placeholder="Enter your password"
        required
      >
        <NuxtLink class="ui-action-link" to="/forgot-password">Forgot password?</NuxtLink>
        <template #icon><LockKeyhole :size="18" /></template>
      </PortalAuthField>
      <p v-if="error" role="alert" class="portal-error">{{ error }}</p>
      <button
        class="ui-button ui-button--primary auth-submit"
        type="submit"
        :disabled="busy || (Boolean(route.query.sig) && checkingDesktop)"
        :aria-busy="busy"
      >
        {{ busy ? 'Signing in…' : 'Sign in' }}
        <ArrowRight v-if="!busy" :size="17" aria-hidden="true" />
      </button>
    </FormRoot>
    <p class="mt-6 text-center text-sm text-casepacket-muted">
      New to CasePacket?
      <NuxtLink class="ui-action-link" :to="{ path: '/sign-up', query: signUpQuery }">
        Create an account
      </NuxtLink>
    </p>

    <template #footer>
      <strong>CasePacket</strong><span aria-hidden="true">·</span>
      <NuxtLink to="/terms/" target="_blank">Terms</NuxtLink><span aria-hidden="true">·</span>
      <NuxtLink to="/privacy/" target="_blank">Privacy</NuxtLink>
    </template>
    <template #brand-copy>
      <p class="portal-eyebrow">The modern legal workspace</p>
      <h2 id="auth-brand-heading">From scattered documents to court-ready bundles.</h2>
      <p class="auth-brand-description">
        Organize case documents, build structured legal bundles, and automate pagination, indexing,
        and bookmarks in one workspace.
      </p>
    </template>
  </PortalAuthShell>
</template>
