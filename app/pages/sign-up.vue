<script setup lang="ts">
import { ArrowRight, UserPlus } from '@lucide/vue'
import { FormRoot } from 'reka-ui'
import { authClient, emailVerificationStorageKey } from '~~/lib/auth-client'
import { emailTypo } from '~/utils/email-typo'
import { signupOrigin, clearAcquisition } from '~/utils/acquisition'
import { authReturnTo } from '~/utils/auth-return-to'

definePageMeta({ layout: false })
usePrivatePageSeo('Create account', 'Create a CasePacket account with your email address.')
const route = useRoute()
const router = useRouter()
const signInQuery = computed(() =>
  route.query.sig ? route.query : { returnTo: authReturnTo(route.query.returnTo) },
)
const signIn = computed(() => ({ path: '/sign-in', query: signInQuery.value }))
const inviteToken = computed(
  () => /^\/invite\/([\w-]{43})\/?(?:[?#].*)?$/.exec(authReturnTo(route.query.returnTo) || '')?.[1],
)
const invited = computed(() => Boolean(inviteToken.value))
const { data: invitation, pending: checkingInvitation } = await useFetch(
  () => `/api/membership/invitation-preview/${inviteToken.value || ''}`,
  { immediate: invited.value },
)
const activeInvitation = computed(
  () => invitation.value?.status === 'pending' && invitation.value.type === 'member',
)
const accountType = ref<'personal' | 'organisation'>()
const firmName = ref('')
const teamSize = ref('')
const mobile = ref('')
const choiceError = ref(false)
const firstChoice = ref<HTMLInputElement>()
const draft = useSignupDraft()
const { name, email } = toRefs(draft.value)
const password = ref('')
if (import.meta.client && route.query.differentEmail === '1') {
  accountType.value = draft.value.accountType
  firmName.value = draft.value.firmName
  teamSize.value = draft.value.teamSize
  mobile.value = draft.value.mobile
  email.value = ''
}
watch(
  invitation,
  (value) => {
    if (value?.email) email.value = value.email
  },
  { immediate: true },
)
const busy = ref(false)
const error = ref('')
const emailError = ref('')
const accountExists = ref(false)
const suggestedEmail = computed(() => emailTypo(email.value))
watch(email, () => {
  emailError.value = ''
  accountExists.value = false
})

async function submit() {
  if (busy.value || (invited.value && !activeInvitation.value)) return
  if (!invited.value && !accountType.value) {
    choiceError.value = true
    await nextTick()
    firstChoice.value?.focus()
    return
  }
  busy.value = true
  error.value = ''
  emailError.value = ''
  accountExists.value = false
  try {
    const signupBody = {
      ...(invited.value ? {} : signupOrigin()),
      invitationToken: inviteToken.value,
      signupAccountType: invited.value ? undefined : accountType.value,
      signupOrganisationName: accountType.value === 'organisation' ? firmName.value : undefined,
      signupTeamSize: accountType.value === 'organisation' ? teamSize.value : undefined,
      contactMobile: mobile.value.trim() || undefined,
      name: name.value.trim(),
      email: (invitation.value?.email || email.value).trim(),
      password: password.value,
      callbackURL: router.resolve(signIn.value).href,
    }
    const result = await authClient.signUp.email(signupBody)
    if (!result.error) clearAcquisition()
    if (result.error) {
      accountExists.value = result.error.code === 'ACCOUNT_ALREADY_EXISTS'
      if (
        accountExists.value ||
        ['TEMPORARY_EMAIL', 'UNDELIVERABLE_EMAIL'].includes(result.error.code || '')
      ) {
        emailError.value = result.error.message || 'Enter your work or personal email.'
        await nextTick()
        document.getElementById('email')?.focus()
      } else error.value = result.error.message || 'We could not create your account.'
      return
    }
    Object.assign(draft.value, {
      accountType: accountType.value,
      firmName: firmName.value,
      teamSize: teamSize.value,
      mobile: mobile.value,
    })
    const sentAt = Date.now()
    // Shared across tabs, so the email link continues the same way when it opens a new tab.
    localStorage.setItem(
      emailVerificationStorageKey,
      JSON.stringify({
        email: signupBody.email.toLowerCase(),
        invitationToken: inviteToken.value,
        query: signInQuery.value,
        sentAt,
        wrongAttempts: 0,
      }),
    )
    await navigateTo({ path: '/verify-email' })
  } catch {
    error.value = 'Account creation is temporarily unavailable. Please try again.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <PortalAccountEntry
    title="Create your account"
    eyebrow="Get started"
    :description="
      invited
        ? 'Create your account to join the team.'
        : 'Start your free 7-day trial. No payment details needed.'
    "
    signup
  >
    <template #icon><UserPlus :size="23" /></template>
    <p v-if="checkingInvitation" class="mt-6" role="status">Checking invitation…</p>
    <p
      v-if="invited && !checkingInvitation && !activeInvitation"
      class="portal-error mt-6"
      role="alert"
    >
      This invitation is unavailable. Ask the sender for a new invitation.
    </p>
    <FormRoot
      v-if="!invited || activeInvitation"
      id="signup-form"
      class="account-entry-form signup-form"
      method="post"
      @submit.prevent="submit"
    >
      <fieldset v-if="!invited" :aria-describedby="choiceError ? 'signup-choice-error' : undefined">
        <legend class="portal-label">Who is CasePacket for?</legend>
        <div class="signup-account-options">
          <label class="signup-account-option">
            <input
              ref="firstChoice"
              v-model="accountType"
              type="radio"
              name="signup-account-type"
              value="personal"
              aria-required="true"
              @change="choiceError = false"
            />
            <span
              ><strong class="block">Just me</strong
              ><span class="signup-muted">I practise on my own.</span></span
            >
          </label>
          <label class="signup-account-option">
            <input
              v-model="accountType"
              type="radio"
              name="signup-account-type"
              value="organisation"
              aria-required="true"
              @change="choiceError = false"
            />
            <span
              ><strong class="block">My chamber or firm</strong
              ><span class="signup-muted">I'll add juniors or colleagues.</span></span
            >
          </label>
        </div>
        <p v-if="choiceError" id="signup-choice-error" class="portal-error mt-2" role="alert">
          Choose who CasePacket is for.
        </p>
      </fieldset>
      <template v-if="!invited && accountType === 'organisation'">
        <PortalAuthField
          id="chamber-name"
          v-model="firmName"
          label="Chamber or firm name"
          autocomplete="organization"
          minlength="2"
          maxlength="100"
          hint="Shown on invitations and invoices. You can change it later."
          required
        />
        <div>
          <label class="portal-label" for="signup-team-size"
            >How many people will use CasePacket?</label
          >
          <select id="signup-team-size" v-model="teamSize" class="portal-input" required>
            <option value="" disabled>Choose a team size</option>
            <option value="2-3">2–3</option>
            <option value="4-10">4–10</option>
            <option value="11+">More than 10</option>
          </select>
        </div>
      </template>
      <PortalAuthField id="name" v-model="name" label="Full name" autocomplete="name" required />
      <PortalAuthField
        id="email"
        v-model="email"
        label="Email address"
        type="email"
        autocomplete="email"
        :readonly="invited"
        :aria-invalid="Boolean(emailError)"
        :aria-describedby="
          emailError ? 'signup-email-error' : suggestedEmail ? 'signup-email-suggestion' : undefined
        "
        required
      />
      <p v-if="emailError" id="signup-email-error" role="alert" class="portal-error">
        {{ emailError }}
        <NuxtLink v-if="accountExists" class="portal-link" :to="signIn">Sign in</NuxtLink>
      </p>
      <p v-if="suggestedEmail && !invited" id="signup-email-suggestion" class="text-sm">
        Did you mean
        <button class="portal-link" type="button" @click="email = suggestedEmail">
          {{ suggestedEmail }}</button>?
      </p>
      <PortalAuthField
        id="password"
        v-model="password"
        label="Password"
        type="password"
        autocomplete="new-password"
        minlength="8"
        hint="Use at least 8 characters."
        required
      />
      <PortalAuthField
        id="signup-mobile"
        v-model="mobile"
        label="Mobile number (optional)"
        type="tel"
        autocomplete="tel"
        hint="We'll only use it to help you get started, for example on WhatsApp."
      />
    </FormRoot>
    <template #footer>
      <div class="signup-actions">
        <template v-if="!invited || activeInvitation">
          <p v-if="error" role="alert" class="portal-error">{{ error }}</p>
          <p id="sign-up-legal" class="signup-legal">
            By creating an account, you agree to the
            <NuxtLink class="portal-link" to="/terms/" target="_blank"
              >Terms and Conditions</NuxtLink
            >
            and confirm that you have read the
            <NuxtLink class="portal-link" to="/privacy/" target="_blank">Privacy Policy</NuxtLink>.
          </p>
          <button
            class="portal-button account-entry-button"
            type="submit"
            form="signup-form"
            :disabled="busy"
            :aria-busy="busy"
            aria-describedby="sign-up-legal"
          >
            {{
              busy
                ? 'Creating account…'
                : invited
                  ? `Create account and join ${invitation?.firmName}`
                  : 'Create account'
            }}
            <ArrowRight v-if="!busy" :size="17" aria-hidden="true" />
          </button>
        </template>
        <p class="signup-register">
          Already have an account? <NuxtLink class="portal-link" :to="signIn">Sign in</NuxtLink>
        </p>
      </div>
    </template>
  </PortalAccountEntry>
</template>

<style scoped>
.signup-form {
  --account-entry-form-gap: 20px;
}

.signup-account-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 165px), 1fr));
  gap: 12px;
}

.signup-account-option {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 13px;
  border: 1px solid var(--line-strong);
  border-radius: 10px;
  background: var(--surface);
  cursor: pointer;
}

.signup-account-option:has(:checked) {
  border-color: var(--focus);
  background: color-mix(in srgb, var(--surface) 94%, var(--accent));
}

.signup-account-option:focus-within {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}

.signup-account-option input {
  flex: none;
  margin-top: 3px;
  accent-color: var(--accent);
}

.signup-muted,
.signup-legal,
.signup-register {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}

.signup-actions {
  display: grid;
  gap: 10px;
  width: 100%;
  max-width: 540px;
}

.signup-register {
  text-align: center;
}

@container (height < 240px) {
  .signup-actions {
    grid-template-columns: minmax(0, 2fr) minmax(105px, 1fr);
    align-items: center;
    gap: 5px 10px;
  }

  .signup-legal,
  .signup-actions > .portal-error,
  .signup-register:only-child {
    grid-column: 1 / -1;
  }

  .signup-actions .account-entry-button {
    padding-inline: 20px;
  }

  .signup-actions .account-entry-button svg {
    display: none;
  }

  .signup-legal,
  .signup-register {
    font-size: 12px;
    line-height: 1.35;
  }
}

@media (width > 900px) and (prefers-reduced-motion: no-preference) {
  .signup-actions {
    animation: signup-actions-enter 260ms ease-out both;
  }

  @keyframes signup-actions-enter {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }
}
</style>
