<script setup lang="ts">
import { Check } from '@lucide/vue'
import background from '~/assets/account/account-background.mp4'
import poster from '~/assets/account/account-background.webp'
import mark from '~/assets/account/casepacket-mark-transparent.svg'
import { authSwitchQuery } from '~/utils/auth-return-to'

const route = useRoute()
const signup = computed(() => route.name === 'sign-up')
const signIn = computed(() => ({ path: '/sign-in', query: authSwitchQuery(route.query) }))
const entry = useTemplateRef('entry')
const scene = useTemplateRef('scene')
const playing = ref(false)

useAccountTransition(entry, signup)

onMounted(() => {
  const video = scene.value!
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection

  function syncPlayback() {
    video.autoplay = !reduced.matches && !connection?.saveData
    if (!video.autoplay || document.hidden) {
      video.pause()
      return
    }
    video.muted = true
    // The poster remains visible when the browser blocks background playback.
    void video.play().catch(() => {})
  }

  syncPlayback()
  reduced.addEventListener('change', syncPlayback)
  document.addEventListener('visibilitychange', syncPlayback)
  onBeforeUnmount(() => {
    reduced.removeEventListener('change', syncPlayback)
    document.removeEventListener('visibilitychange', syncPlayback)
  })
})
</script>

<template>
  <div
    ref="entry"
    class="account-access"
    :class="{ playing }"
    :data-mode="signup ? 'signup' : 'signin'"
  >
    <div class="landscape" aria-hidden="true">
      <video
        ref="scene"
        muted
        loop
        playsinline
        disablepictureinpicture
        preload="none"
        :poster="poster"
        :src="background"
        @playing="playing = true"
        @pause="playing = false"
      />
    </div>
    <header>
      <NuxtLink to="/" aria-label="CasePacket home" class="brand">
        <img src="/brand/casepacket-wordmark-dark.png" width="660" height="142" alt="CasePacket" />
      </NuxtLink>
      <NuxtLink v-if="signup" class="quick-signin ui-data-link" :to="signIn">Sign in</NuxtLink>
      <ThemeToggle />
    </header>
    <main class="account-entry">
      <section class="welcome" aria-labelledby="welcome-heading">
        <div class="logo-orbits" aria-hidden="true">
          <div class="orbit far"></div>
          <div class="orbit near"></div>
          <img :src="mark" width="140" height="140" alt="" />
        </div>
        <h2 id="welcome-heading">{{ signup ? 'Welcome, counsel.' : 'Your legal workspace.' }}</h2>
        <p>Prepare court-ready bundles on your own or with your chamber.</p>
        <ul>
          <li>
            <Check aria-hidden="true" />
            <div>
              <strong>Organise each matter</strong>
              <span>Keep pleadings, orders and exhibits together.</span>
            </div>
          </li>
          <li>
            <Check aria-hidden="true" />
            <div>
              <strong>Build your bundle</strong>
              <span>Automate page numbers, indexes and bookmarks.</span>
            </div>
          </li>
        </ul>
      </section>
      <div class="account">
        <section class="glass" aria-labelledby="account-heading">
          <div class="panel-surface" aria-hidden="true"></div>
          <slot />
        </section>
        <p v-if="!signup" id="policies">
          <NuxtLink class="ui-data-link" to="/">CasePacket</NuxtLink> ·
          <NuxtLink class="ui-data-link" to="/terms/" target="_blank">Terms</NuxtLink> ·
          <NuxtLink class="ui-data-link" to="/privacy/" target="_blank">Privacy</NuxtLink>
        </p>
      </div>
    </main>
  </div>
</template>

<style src="~/assets/css/account-access.css"></style>
