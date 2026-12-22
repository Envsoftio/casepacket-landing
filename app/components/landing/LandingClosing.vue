<script setup lang="ts">
import {
  CheckboxIndicator,
  CheckboxRoot,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldRoot,
  FormRoot,
} from 'reka-ui'
import { Check, ChevronDown, Star } from '@lucide/vue'
import supportEmail from '~/data/support-contact'
import { vAnimateChange } from '~/utils/landing/animate-change'

const roles = [
  'Advocate',
  'Barrister or solicitor',
  'Law firm or chambers team',
  'Paralegal or legal operations',
  'Other',
]
const endpoint = '/.netlify/functions/early-access'
const initiallyEnabled = useRuntimeConfig().public.casepacket.earlyAccessEnabled
const { data: availability } = useFetch<{
  enabled: boolean
  livePreview?: boolean
  linux?: boolean
}>(endpoint, { server: false, retry: 0 })
const enabled = computed(() => availability.value?.enabled ?? initiallyEnabled)
const form = reactive({
  name: '',
  email: '',
  role: '',
  platform: '',
  contactConsent: false,
  website: '',
})
const ready = ref(false)
const pending = ref(false)
const submitted = ref(false)
const errorMessage = ref('')
const submissionStatus = useTemplateRef('submissionStatus')
onMounted(() => {
  ready.value = true
})

async function submitEarlyAccess() {
  if (!ready.value || pending.value || !enabled.value) return
  pending.value = true
  errorMessage.value = ''
  try {
    const receipt = await $fetch<{ success: boolean }>(endpoint, {
      method: 'POST',
      body: { ...form, name: form.name.trim(), email: form.email.trim() },
      retry: 0,
    })
    if (receipt?.success !== true) throw new Error('Signup was not confirmed')
    submitted.value = true
    await nextTick()
    submissionStatus.value?.focus()
  } catch {
    errorMessage.value = 'We couldn’t save your signup. Please try again.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section id="early-access" class="closing" aria-labelledby="early-access-title">
    <div id="product-overview" class="signup-inner">
      <div class="signup-copy">
        <h2 id="early-access-title">Get early access to CasePacket</h2>
        <p>Join the list for launch updates and an invitation when access opens.</p>
        <div v-if="enabled" class="signup-benefit">
          <Star aria-hidden="true" />
          <div>
            <h3>One month free after launch</h3>
            <p>You can join the list without entering payment details.</p>
          </div>
        </div>
      </div>

      <div class="signup-card">
        <div
          v-if="submitted"
          ref="submissionStatus"
          class="signup-status"
          role="status"
          tabindex="-1"
        >
          <Check aria-hidden="true" />
          <h3>You’re on the list.</h3>
          <p>We’ll email you about early access and launch.</p>
        </div>
        <template v-else>
          <header>
            <h3 id="early-access-form-title">Early access registration</h3>
            <p v-if="availability?.livePreview && enabled">
              This form joins the live CasePacket early access list.
            </p>
            <p v-if="!enabled" role="status">Registration isn’t open yet.</p>
          </header>
          <div v-if="!enabled" class="actions">
            <LandingTrialLink placement="closing" class="button solid"
              >Start free 7-day trial <svg aria-hidden="true"><use href="#arrow" /></svg
            ></LandingTrialLink>
            <a class="button outline" :href="`mailto:${supportEmail}`"
              >Contact us <svg aria-hidden="true"><use href="#arrow" /></svg
            ></a>
          </div>
          <FormRoot
            v-if="enabled"
            method="post"
            :aria-busy="pending"
            aria-labelledby="early-access-form-title"
            @submit.prevent="submitEarlyAccess"
          >
            <div class="signup-fields">
              <FieldRoot class="signup-field-full" name="name" required :disabled="pending">
                <FieldLabel for="early-access-name">Full name</FieldLabel>
                <FieldControl
                  id="early-access-name"
                  v-model="form.name"
                  autocomplete="name"
                  pattern="\s*[\p{L}\p{M}].*"
                  maxlength="120"
                />
                <FieldError class="signup-field-error">Enter your full name.</FieldError>
              </FieldRoot>

              <FieldRoot class="signup-field-full" name="email" required :disabled="pending">
                <FieldLabel for="early-access-email">Work email</FieldLabel>
                <FieldControl
                  id="early-access-email"
                  v-model="form.email"
                  type="email"
                  autocomplete="email"
                  pattern="[^=+\-].*@.+\..+"
                  maxlength="254"
                />
                <FieldError class="signup-field-error"
                  >Enter a valid work email address.</FieldError
                >
              </FieldRoot>

              <FieldRoot name="role" :disabled="pending">
                <FieldLabel for="early-access-role">Your role <span>(optional)</span></FieldLabel>
                <div class="signup-select">
                  <select
                    class="casepacket-select"
                    id="early-access-role"
                    name="role"
                    v-model="form.role"
                    :disabled="pending"
                  >
                    <option value="">Select a role</option>
                    <option v-for="role in roles" :key="role">{{ role }}</option>
                  </select>
                  <ChevronDown :size="14" aria-hidden="true" />
                </div>
              </FieldRoot>

              <FieldRoot name="platform" :disabled="pending">
                <FieldLabel for="early-access-platform"
                  >Preferred platform <span>(optional)</span></FieldLabel
                >
                <div class="signup-select">
                  <select
                    class="casepacket-select"
                    id="early-access-platform"
                    name="platform"
                    v-model="form.platform"
                    :disabled="pending"
                  >
                    <option value="">Select a platform</option>
                    <option>Windows</option>
                    <option>macOS</option>
                    <option v-if="availability?.linux ?? initiallyEnabled">Linux</option>
                    <option value="Both">Windows and macOS</option>
                  </select>
                  <ChevronDown :size="14" aria-hidden="true" />
                </div>
              </FieldRoot>
            </div>

            <label aria-hidden="true" hidden>
              Website
              <input v-model="form.website" name="website" tabindex="-1" autocomplete="off" />
            </label>

            <FieldRoot class="signup-consent" name="contact_consent" required :disabled="pending">
              <CheckboxRoot
                id="early-access-consent"
                v-model="form.contactConsent"
                required
                :disabled="pending"
              >
                <CheckboxIndicator><Check :size="14" aria-hidden="true" /></CheckboxIndicator>
              </CheckboxRoot>
              <div>
                <FieldLabel for="early-access-consent">
                  I agree to receive emails about CasePacket early access and launch.
                </FieldLabel>
                <FieldDescription class="signup-privacy">
                  <NuxtLink class="ui-prose-link" to="/privacy/">Privacy policy</NuxtLink>
                </FieldDescription>
                <FieldError class="signup-field-error"
                  >Agree to receive emails to join the list.</FieldError
                >
              </div>
            </FieldRoot>

            <p v-if="errorMessage" class="signup-error" role="alert">{{ errorMessage }}</p>
            <button class="button solid" type="submit" :disabled="!ready || pending">
              <span v-animate-change="pending">{{
                pending ? 'Sending…' : 'Join early access'
              }}</span>
              <svg aria-hidden="true"><use href="#arrow" /></svg>
            </button>
            <noscript><p>Enable JavaScript to register online.</p></noscript>
          </FormRoot>
        </template>
      </div>
    </div>
  </section>
</template>
