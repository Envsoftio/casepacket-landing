<script setup lang="ts">
import { Check } from '@lucide/vue'
import background from '~/assets/account/account-background.mp4'
import mobileBackground from '~/assets/account/account-background-mobile.mp4'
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
useHead({
  link: [{ rel: 'preload', as: 'image', href: poster, type: 'image/webp', fetchpriority: 'high' }],
})

onMounted(() => {
  const video = scene.value!
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const connection = (
    navigator as Navigator & {
      connection?: EventTarget & { saveData?: boolean; effectiveType?: string }
    }
  ).connection
  const events = new AbortController()
  const { signal } = events

  function syncPlayback() {
    video.autoplay = !reduced.matches && !connection?.saveData && !document.hidden
    if (!video.autoplay) {
      video.pause()
      return
    }
    // Pick once. Resizing or changing forms must not restart a playing video.
    if (!video.src) {
      const slow = ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')
      video.src = slow || matchMedia('(max-width: 900px)').matches ? mobileBackground : background
    }
    video.muted = true
    // The poster remains visible when the browser blocks background playback.
    void video.play().catch(() => {})
  }

  // The poster paints with the server-rendered form. Wait for page resources
  // and hydration before the decorative video competes for the connection.
  function start() {
    reduced.addEventListener('change', syncPlayback, { signal })
    connection?.addEventListener('change', syncPlayback, { signal })
    document.addEventListener('visibilitychange', syncPlayback, { signal })
    syncPlayback()
  }
  onNuxtReady(
    () => {
      if (document.readyState === 'complete') start()
      else window.addEventListener('load', start, { once: true, signal })
    },
    { signal, timeout: 1200 },
  )

  onBeforeUnmount(() => {
    events.abort()
    if (video.src) {
      video.removeAttribute('src')
      video.load()
    }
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
        @playing="playing = true"
        @pause="playing = false"
      />
    </div>
    <header>
      <NuxtLink to="/" aria-label="CasePacket home" class="brand" prefetch-on="interaction">
        <img src="/brand/casepacket-wordmark-dark.svg" width="1426" height="307" alt="CasePacket" />
      </NuxtLink>
      <NuxtLink v-if="signup" class="quick-signin ui-data-link" :to="signIn">Sign in</NuxtLink>
      <ThemeToggle />
    </header>
    <main class="account-entry">
      <section class="welcome" aria-labelledby="welcome-heading">
        <div class="logo-orbits" aria-hidden="true">
          <div class="orbit far"></div>
          <div class="orbit near"></div>
          <img :src="mark" width="140" height="140" alt="" fetchpriority="high" />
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
          <NuxtLink class="ui-data-link" to="/" prefetch-on="interaction">CasePacket</NuxtLink> ·
          <NuxtLink class="ui-data-link" to="/terms/" target="_blank">Terms</NuxtLink> ·
          <NuxtLink class="ui-data-link" to="/privacy/" target="_blank">Privacy</NuxtLink>
        </p>
      </div>
    </main>
  </div>
</template>

<style src="~/assets/css/account-access.css"></style>
