<script setup lang="ts">
import { ArrowRight, Mail, KeyRound } from '@lucide/vue'
import { FormRoot } from 'reka-ui'
import type { LocationQueryRaw } from 'vue-router'
import {
  desktopSignInClient,
  emailVerificationClient,
  emailVerificationStorageKey as storageKey,
} from '~~/lib/auth-client'
import { authReturnTo } from '~/utils/auth-return-to'
import { openDesktop, type DesktopRequest } from '~/utils/open-desktop'

// The email link fragment carries confirmation details, so it must stay out of scroll selectors.
definePageMeta({ layout: 'account-access', viewTransition: false, scrollToTop: false })
usePrivatePageSeo('Confirm email', 'Confirm the email address on your CasePacket account.')
const route = useRoute()
// Shared across tabs, so the email link continues where the person was going when it opens a new tab.
const pendingLifetime = 60 * 60_000
const email = ref(typeof route.query.email === 'string' ? route.query.email : '')
const code = ref('')
const query = ref<LocationQueryRaw>(route.query)
const sentAt = ref(0)
const now = ref(Date.now())
const wrongAttempts = ref(0)
const busy = ref(false)
const ready = ref(false)
const message = ref('')
const error = ref('')
const confirmed = ref(false)
const confirmedInAnotherTab = ref(false)
const continued = ref(false)
const fromSignIn = ref(false)
const invitationToken = ref<string>()
let interval: ReturnType<typeof setInterval> | undefined

const retryAfter = computed(() =>
  Math.max(0, Math.ceil((sentAt.value + 60_000 - now.value) / 1000)),
)
const signIn = computed(() => ({ path: '/sign-in', query: query.value }))
const backToSignup = computed(() => ({
  path: '/sign-up',
  query: { ...query.value, differentEmail: '1' },
}))
const invitationPath = computed(() =>
  invitationToken.value ? `/invite/${invitationToken.value}` : undefined,
)

function readPending() {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || 'null')
  } catch {
    return null
  }
}

function remember() {
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      email: email.value,
      query: query.value,
      sentAt: sentAt.value,
      wrongAttempts: wrongAttempts.value,
      invitationToken: invitationToken.value,
      fromSignIn: fromSignIn.value,
    }),
  )
}

async function confirm(fromLink = false) {
  if (busy.value || !/^\d{6}$/.test(code.value)) return
  busy.value = true
  error.value = ''
  try {
    const desktop = query.value.sig
      ? await $fetch<{ desktop: DesktopRequest | null }>('/api/portal/desktop-sign-in', {
          query: query.value,
        })
          .then((response) => response.desktop)
          .catch(() => null)
      : null
    const body = { email: email.value.trim(), otp: code.value }
    const result = desktop
      ? await desktopSignInClient.emailOtp.verifyEmail({
          ...body,
          ...{ oauth_query: desktop.signed },
        })
      : await emailVerificationClient.emailOtp.verifyEmail(body)
    if (result.error) {
      if (result.error.code === 'INVALID_OTP') {
        wrongAttempts.value++
        if (continued.value) remember()
        const attemptsLeft = Math.max(0, 5 - wrongAttempts.value)
        error.value =
          sentAt.value && Date.now() - sentAt.value >= 15 * 60_000
            ? 'This code has expired. Request a new code.'
            : attemptsLeft
              ? `Check the code and try again. ${attemptsLeft} ${attemptsLeft === 1 ? 'attempt' : 'attempts'} left.`
              : 'Too many attempts. Request a new code.'
      } else error.value = 'We could not confirm your email. Try again or request a new code.'
      return
    }
    confirmed.value = true
    if (continued.value) {
      if (readPending()?.email === email.value) localStorage.removeItem(storageKey)
      clearNuxtState('signup-draft')
    }
    if (desktop) {
      if (result.data && 'url' in result.data && typeof result.data.url === 'string') {
        await openDesktop(desktop, result.data.url)
      } else error.value = 'Return to CasePacket on your computer and start sign-in again.'
      return
    }
    if ((fromLink && !continued.value) || query.value.sig) return
    const destination = authReturnTo(query.value.returnTo) || '/portal'
    if (invitationPath.value && destination === invitationPath.value) {
      try {
        const invitation = await $fetch<{ accountId: string }>(
          `/api/membership/invitations/${invitationToken.value}`,
          { method: 'POST' },
        )
        await refreshNuxtData('portal-context')
        await navigateTo(`/a/${invitation.accountId}/overview`, { replace: true })
        return
      } catch {
        // The invitation can change while the address is being verified.
      }
    }
    await navigateTo(destination, { replace: true })
  } catch {
    error.value = confirmed.value
      ? 'We could not open your workspace. Try opening it below.'
      : 'We could not finish confirming your email. Try signing in.'
  } finally {
    busy.value = false
  }
}

async function resend() {
  if (busy.value || retryAfter.value) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    const result = await emailVerificationClient.emailOtp.sendVerificationOtp({
      email: email.value.trim(),
      type: 'email-verification',
    })
    if (result.error) {
      error.value = 'We could not request a code. Wait a minute and try again.'
      return
    }
    sentAt.value = now.value = Date.now()
    wrongAttempts.value = 0
    remember()
    message.value = 'If this address can be confirmed, we sent a new code.'
  } catch {
    error.value = 'We could not request a code. Check your connection and try again.'
  } finally {
    busy.value = false
  }
}

// The email link can confirm the address in another tab. Show that here instead of a code
// that no longer works.
async function confirmedByAnotherTab(event: StorageEvent) {
  if (event.key !== storageKey || event.newValue !== null || !continued.value) return
  const session = await $fetch<{ user?: { email: string; emailVerified: boolean } } | null>(
    '/api/auth/get-session',
  ).catch(() => null)
  if (session?.user?.emailVerified && session.user.email.toLowerCase() === email.value) {
    confirmedInAnotherTab.value = true
  }
}

onMounted(() => {
  window.addEventListener('storage', confirmedByAnotherTab)
  const saved = readPending()
  const link = new URLSearchParams(window.location.hash.slice(1))
  const linkedEmail = link.get('email')?.trim().toLowerCase()
  const linkedCode = link.get('code')
  if (saved) {
    if (Date.now() - (Number(saved.sentAt) || 0) > pendingLifetime) {
      localStorage.removeItem(storageKey)
    } else if (typeof saved.email === 'string' && (!linkedEmail || saved.email === linkedEmail)) {
      email.value = saved.email
      query.value = saved.query || {}
      sentAt.value = saved.sentAt
      wrongAttempts.value = saved.wrongAttempts || 0
      continued.value = true
      invitationToken.value = saved.invitationToken
      fromSignIn.value = saved.fromSignIn === true
    }
  }
  if (linkedEmail && linkedCode) {
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search,
    )
    email.value = linkedEmail
    code.value = linkedCode
    sentAt.value = Number(link.get('issued')) || sentAt.value
    void confirm(true)
  }
  ready.value = true
  interval = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})
onUnmounted(() => {
  window.removeEventListener('storage', confirmedByAnotherTab)
  if (interval) clearInterval(interval)
})
</script>

<template>
  <div class="panel-content">
    <h1 id="account-heading" tabindex="-1">
      {{ confirmed || confirmedInAnotherTab ? 'Email confirmed' : 'Confirm your email' }}
    </h1>
    <template v-if="confirmed || confirmedInAnotherTab">
      <p class="subtitle">
        {{
          query.sig
            ? 'You can return to CasePacket on your computer to sign in.'
            : 'You can now open your CasePacket workspace.'
        }}
      </p>
      <p v-if="error" role="alert" class="portal-error mt-3">{{ error }}</p>
      <NuxtLink class="portal-link ui-data-link mt-6 inline-block text-sm" to="/portal"
        >Open your workspace</NuxtLink
      >
    </template>
    <template v-else>
      <p v-if="fromSignIn" class="subtitle">
        Confirm your email address to finish signing in. Use the latest six-digit code sent to
        {{ email }}.
      </p>
      <p v-else class="subtitle">
        Enter the six-digit code from your confirmation email{{ email ? ` (${email})` : '' }}.
      </p>
      <FormRoot class="signin-form" method="post" @submit.prevent="confirm()">
        <PortalAuthField
          v-if="!continued"
          id="verification-email"
          v-model="email"
          label="Email address"
          type="email"
          autocomplete="email"
          required
        >
          <template #icon><Mail :size="18" /></template>
        </PortalAuthField>
        <PortalAuthField
          id="verification-code"
          v-model="code"
          label="Confirmation code"
          inputmode="numeric"
          autocomplete="one-time-code"
          pattern="[0-9]{6}"
          maxlength="6"
          required
        >
          <template #icon><KeyRound :size="18" /></template>
        </PortalAuthField>
        <p v-if="message" role="status" class="account-message">{{ message }}</p>
        <p v-if="error" role="alert" class="portal-error">{{ error }}</p>
        <button class="primary" type="submit" :disabled="busy || !ready">
          {{ busy ? 'Please wait…' : 'Confirm email' }}
          <ArrowRight v-if="!busy" aria-hidden="true" />
        </button>
      </FormRoot>
      <p class="mt-5 account-message">Can't find it? Check spam or promotions.</p>
      <div class="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
        <button
          class="portal-link"
          type="button"
          :disabled="busy || !email || retryAfter > 0"
          @click="resend"
        >
          {{ retryAfter ? `Resend in ${retryAfter}s` : 'Resend code' }}
        </button>
        <NuxtLink class="portal-link ui-data-link" :to="signIn">Sign in</NuxtLink>
        <NuxtLink v-if="invitationPath" class="portal-link ui-data-link" :to="invitationPath">
          Back to invitation
        </NuxtLink>
        <NuxtLink v-else-if="!fromSignIn" class="portal-link ui-data-link" :to="backToSignup">
          Use a different email
        </NuxtLink>
      </div>
    </template>
  </div>
</template>
