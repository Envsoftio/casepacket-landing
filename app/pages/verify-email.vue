<script setup lang="ts">
import { FormRoot } from 'reka-ui'
import type { LocationQueryRaw } from 'vue-router'
import {
  desktopSignInClient,
  emailVerificationClient,
  emailVerificationStorageKey as storageKey,
} from '~~/lib/auth-client'
import { authReturnTo } from '~/utils/auth-return-to'
import { openDesktop, type DesktopRequest } from '~/utils/open-desktop'

definePageMeta({ layout: false })
usePrivatePageSeo('Confirm email', 'Confirm the email address on your CasePacket account.')
const route = useRoute()
const draft = useSignupDraft()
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
const confirmedElsewhere = ref(false)
const confirmedInAnotherTab = ref(false)
const continued = ref(false)
const fromSignIn = ref(false)
const invitationToken = ref<string>()
let interval: ReturnType<typeof setInterval> | undefined

const retryAfter = computed(() =>
  Math.max(0, Math.ceil((sentAt.value + 60_000 - now.value) / 1000)),
)
const differentEmail = computed(() =>
  fromSignIn.value
    ? { path: '/sign-in', query: query.value }
    : {
        path: '/sign-up',
        query: invitationToken.value
          ? { differentEmail: '1' }
          : { ...query.value, differentEmail: '1' },
      },
)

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
        if (continued.value || !fromLink) remember()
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
    localStorage.removeItem(storageKey)
    clearNuxtState('signup-draft')
    if (desktop && result.data && 'url' in result.data && typeof result.data.url === 'string') {
      await openDesktop(desktop, result.data.url)
      return
    }
    if ((fromLink && !continued.value) || query.value.sig) {
      confirmedElsewhere.value = true
      return
    }
    const destination = authReturnTo(query.value.returnTo) || '/portal'
    if (invitationToken.value && destination.startsWith('/invite/' + invitationToken.value)) {
      try {
        const invitation = await $fetch<{ accountId: string }>(
          `/api/membership/invitations/${invitationToken.value}`,
          { method: 'POST' },
        )
        await navigateTo(`/a/${invitation.accountId}/overview`, { replace: true })
        return
      } catch {
        // The invitation can change while the address is being verified.
      }
    }
    await navigateTo(destination, { replace: true })
  } catch {
    error.value = 'We could not finish confirming your email. Try signing in.'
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
  const pending = localStorage.getItem(storageKey)
  const link = new URLSearchParams(window.location.hash.slice(1))
  const linkedEmail = link.get('email')?.trim().toLowerCase()
  const linkedCode = link.get('code')
  if (pending) {
    try {
      const saved = JSON.parse(pending)
      if (Date.now() - (Number(saved.sentAt) || 0) > pendingLifetime) {
        localStorage.removeItem(storageKey)
      } else if (!linkedEmail || saved.email === linkedEmail) {
        email.value = saved.email
        query.value = saved.query
        sentAt.value = saved.sentAt
        wrongAttempts.value = saved.wrongAttempts || 0
        continued.value = true
        invitationToken.value = saved.invitationToken
        fromSignIn.value = saved.fromSignIn === true
      }
    } catch {
      localStorage.removeItem(storageKey)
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
  <PortalAuthShell>
    <h1 class="portal-auth-title">
      {{ confirmedElsewhere || confirmedInAnotherTab ? 'Email confirmed' : 'Confirm your email' }}
    </h1>
    <template v-if="confirmedElsewhere || confirmedInAnotherTab">
      <p class="portal-auth-intro">
        {{
          confirmedInAnotherTab
            ? 'Your email is confirmed in another tab. You can close this one.'
            : 'Your email is confirmed. Go back to CasePacket on your computer and sign in.'
        }}
      </p>
      <NuxtLink class="ui-action-link mt-6" to="/portal">Open your workspace</NuxtLink>
    </template>
    <template v-else>
      <p v-if="fromSignIn" class="portal-auth-intro">
        Confirm your email address to finish signing in. Check {{ email }} for a six-digit code.
      </p>
      <p v-else class="portal-auth-intro">
        Enter the six-digit code we sent{{ email ? ` to ${email}` : ' to your email address' }}.
      </p>
      <FormRoot class="auth-form" method="post" @submit.prevent="confirm()">
        <PortalAuthField
          v-if="!email || !continued"
          id="verification-email"
          v-model="email"
          label="Email address"
          type="email"
          autocomplete="email"
          required
        />
        <PortalAuthField
          id="verification-code"
          v-model="code"
          label="Confirmation code"
          inputmode="numeric"
          autocomplete="one-time-code"
          pattern="[0-9]{6}"
          maxlength="6"
          required
        />
        <p v-if="message" role="status" class="portal-notice">{{ message }}</p>
        <p v-if="error" role="alert" class="portal-error">{{ error }}</p>
        <button
          class="ui-button ui-button--primary auth-submit"
          type="submit"
          :disabled="busy || !ready"
        >
          {{ busy ? 'Please wait…' : 'Confirm email' }}
        </button>
      </FormRoot>
      <p class="mt-5 text-sm text-casepacket-muted">Can't find it? Check spam or promotions.</p>
      <div class="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        <button
          class="portal-link"
          type="button"
          :disabled="busy || !email || retryAfter > 0"
          @click="resend"
        >
          {{ retryAfter ? `Resend in ${retryAfter}s` : 'Resend code' }}
        </button>
        <NuxtLink class="ui-action-link" :to="differentEmail">Use a different email</NuxtLink>
      </div>
    </template>
  </PortalAuthShell>
</template>
