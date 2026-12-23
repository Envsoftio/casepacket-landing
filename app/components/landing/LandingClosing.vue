<script setup lang="ts">
import site from '~~/content/site.json'
import supportEmail from '~/data/support-contact'

const endpoint = '/.netlify/functions/early-access'
const initiallyEnabled = useRuntimeConfig().public.casepacket.earlyAccessEnabled
const { data: availability } = useFetch<{
  enabled: boolean
  livePreview?: boolean
  linux?: boolean
}>(endpoint, { server: false, retry: 0 })
const enabled = computed(() => availability.value?.enabled ?? initiallyEnabled)
</script>

<template>
  <section id="early-access" class="closing" aria-labelledby="early-access-title">
    <div id="product-overview" class="signup-inner">
      <LazyLandingEarlyAccessForm
        v-if="enabled"
        :endpoint="endpoint"
        :linux="availability?.linux ?? initiallyEnabled"
        :live-preview="availability?.livePreview"
      />
      <template v-else>
        <div class="signup-copy">
          <h2 id="early-access-title">Prepare your next court bundle with CasePacket</h2>
          <p>{{ site.trialStart }}</p>
        </div>
        <div class="signup-card">
          <header>
            <h3 id="early-access-form-title">Try CasePacket free for 7 days</h3>
            <p>Create an account and confirm your email. No payment details needed.</p>
          </header>
          <div class="actions">
            <LandingTrialLink placement="closing" class="button solid"
              >Start free 7-day trial <svg aria-hidden="true"><use href="#arrow" /></svg
            ></LandingTrialLink>
            <a class="button outline" :href="`mailto:${supportEmail}`"
              >Contact us <svg aria-hidden="true"><use href="#arrow" /></svg
            ></a>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>
