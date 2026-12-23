<script setup lang="ts">
import LandingTrialLink from '~/components/landing/LandingTrialLink.vue'
import supportEmail from '~/data/support-contact'

const { innerPage } = defineProps<{ innerPage?: boolean }>()
const home = computed(() => (innerPage ? '/' : ''))
const { guidesEnabled } = useAppConfig()
const mast = useTemplateRef('mast')
const toggle = useTemplateRef('toggle')
const expanded = ref(false)
let listeners: AbortController | undefined

function openMenu() {
  return mast.value?.querySelector<HTMLDetailsElement>('details[open]')
}

function closeNavigation() {
  const menu = openMenu()
  if (menu) menu.open = false
  expanded.value = false
}

function dismissMenus(event: Event) {
  const target = event.target
  if (!(target instanceof Element)) return
  if (!mast.value?.contains(target)) {
    closeNavigation()
    return
  }
  // Wait for a tap to finish before collapsing a menu above its target on mobile.
  if (event.type === 'focusin' && !target.matches(':focus-visible')) return
  const menu = openMenu()
  const link = target.closest('a')
  if (event.type === 'click' && link) {
    if (link.hasAttribute('download') || link.protocol === 'mailto:') {
      const trigger = expanded.value ? toggle.value : menu?.querySelector('summary')
      trigger?.focus({ preventScroll: true })
    }
    closeNavigation()
    return
  }
  if (menu && !menu.contains(target)) menu.open = false
}

function handleEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  const menu = openMenu()
  if (menu) {
    menu.open = false
    menu.querySelector('summary')?.focus()
  } else if (expanded.value) {
    expanded.value = false
    toggle.value?.focus()
  }
}

onMounted(() => {
  listeners = new AbortController()
  const options = { signal: listeners.signal }
  document.addEventListener('click', dismissMenus, options)
  document.addEventListener('focusin', dismissMenus, options)
  document.addEventListener('keydown', handleEscape, options)
  matchMedia('(max-width: 1060px)').addEventListener('change', closeNavigation, options)
})

onBeforeUnmount(() => listeners?.abort())
</script>

<template>
  <header ref="mast" class="mast" :class="{ expanded }">
    <div class="wrap mast-inner">
      <a class="brand" :href="innerPage ? '/' : '#top'" aria-label="CasePacket home">
        <BrandLogo />
      </a>
      <ThemeToggle />
      <button
        ref="toggle"
        type="button"
        class="hamburger"
        :aria-expanded="expanded"
        aria-controls="nav"
        :aria-label="expanded ? 'Close navigation' : 'Open navigation'"
        @click="expanded = !expanded"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2 5h20M2 12h20M2 19h20" />
          <path d="M4 4L20 20M4 20L20 4" />
        </svg>
      </button>
      <nav id="nav" aria-label="Main">
        <div class="nav-links">
          <details class="drop" name="home-navigation">
            <summary>
              Product <svg aria-hidden="true"><use href="#down" /></svg>
            </summary>
            <div class="dropdown">
              <a :href="home + '#product'">Product overview</a>
              <a :href="home + '#bundles'">Court bundles</a>
              <a :href="home + '#collation'">Group documents</a>
              <a :href="home + '#pdf-engine'">PDF editing</a>
              <a :href="home + '#ocr'">OCR and search</a>
              <a :href="home + '#local-ai'">Local AI review</a>
              <a :href="home + '#automation'">Automatic pagination</a>
              <a :href="home + '#bookmarks'">Indexing and bookmarks</a>
            </div>
          </details>
          <a :href="home + '#workflow'">How it works</a>
          <details class="drop" name="home-navigation">
            <summary>
              Who it’s for <svg aria-hidden="true"><use href="#down" /></svg>
            </summary>
            <div class="dropdown">
              <a :href="home + '#advocates'">Independent advocates</a>
              <a :href="home + '#chambers'">Chambers</a>
              <a :href="home + '#firms'">Law firms</a>
            </div>
          </details>
          <a :href="home + '#local-processing'">Security</a>
          <details class="drop" name="home-navigation">
            <summary>
              Resources <svg aria-hidden="true"><use href="#down" /></svg>
            </summary>
            <div class="dropdown">
              <a :href="home + '#validation'">Check the bundle</a>
              <a :href="home + '#resources'">Guides and examples</a>
              <NuxtLink v-if="guidesEnabled" to="/guides/" no-prefetch>Guides</NuxtLink>
              <a href="/home/CasePacket-sample-bundle.pdf" download="CasePacket-sample-bundle.pdf">
                Sample bundle PDF <svg aria-hidden="true"><use href="#download" /></svg>
              </a>
              <a :href="home + '#faq'">Frequently asked questions</a>
              <a :href="`mailto:${supportEmail}`">Contact support</a>
            </div>
          </details>
        </div>
        <div class="account">
          <a href="/sign-in" rel="noreferrer">Sign in</a>
          <LandingTrialLink placement="header" class="button solid">
            Start free trial <svg aria-hidden="true"><use href="#arrow" /></svg>
          </LandingTrialLink>
        </div>
      </nav>
    </div>
  </header>
</template>
