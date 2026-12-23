<script setup lang="ts">
import '~/assets/css/portal.css'

const props = defineProps<{
  title?: string
  eyebrow?: string
  description?: string
  signup?: boolean
  complementaryBrand?: boolean
}>()
const entry = useTemplateRef<HTMLElement>('entry')
const body = useTemplateRef<HTMLElement>('body')
const mobileSignup = ref(false)
let stopViewportUpdates: (() => void) | undefined

onMounted(() => {
  if (!props.signup) return

  const mobile = window.matchMedia('(max-width: 900px), (pointer: coarse) and (max-height: 600px)')
  const viewport = window.visualViewport

  function syncViewport() {
    mobileSignup.value = mobile.matches
    if (!viewport || !entry.value) return

    if (!mobile.matches || viewport.scale !== 1) {
      entry.value.style.removeProperty('--signup-viewport-height')
      entry.value.style.removeProperty('--signup-viewport-top')
      return
    }

    entry.value.style.setProperty('--signup-viewport-height', `${viewport.height}px`)
    entry.value.style.setProperty('--signup-viewport-top', `${viewport.offsetTop}px`)

    const focused = document.activeElement
    const scrollArea = body.value
    if (!focused?.matches('input, select') || !scrollArea?.contains(focused)) return

    const field = focused.getBoundingClientRect()
    const area = scrollArea.getBoundingClientRect()
    const inset = Math.min(12, Math.max(0, (area.height - field.height) / 2))
    if (field.bottom > area.bottom - inset) {
      scrollArea.scrollTop += field.bottom - area.bottom + inset
    } else if (field.top < area.top + inset) {
      scrollArea.scrollTop += field.top - area.top - inset
    }
  }

  syncViewport()
  mobile.addEventListener('change', syncViewport)
  viewport?.addEventListener('resize', syncViewport)
  viewport?.addEventListener('scroll', syncViewport)
  stopViewportUpdates = () => {
    mobile.removeEventListener('change', syncViewport)
    viewport?.removeEventListener('resize', syncViewport)
    viewport?.removeEventListener('scroll', syncViewport)
  }
})

onBeforeUnmount(() => stopViewportUpdates?.())
</script>

<template>
  <main ref="entry" class="account-entry" :class="{ 'account-entry-signup': signup }">
    <section
      class="account-entry-panel"
      :aria-labelledby="title ? 'account-entry-heading' : undefined"
    >
      <header class="account-entry-toolbar">
        <NuxtLink to="/" class="account-entry-brand mobile-brand" prefetch-on="interaction"
          ><BrandLogo
        /></NuxtLink>
        <ThemeToggle />
      </header>
      <div id="account-entry-body" ref="body" class="account-entry-body">
        <div class="account-entry-content">
          <span v-if="$slots.icon" class="account-entry-mark" aria-hidden="true"
            ><slot name="icon"
          /></span>
          <p v-if="eyebrow" class="account-entry-eyebrow">{{ eyebrow }}</p>
          <h1 v-if="title" id="account-entry-heading">{{ title }}</h1>
          <p v-if="description" class="account-entry-description">{{ description }}</p>
          <slot />
        </div>
      </div>
      <footer v-if="$slots.footer" class="account-entry-footer"><slot name="footer" /></footer>
    </section>
    <Teleport to="#account-entry-body" :disabled="!mobileSignup">
      <section
        class="account-entry-intro"
        :role="complementaryBrand ? 'complementary' : undefined"
        aria-labelledby="account-entry-product-heading"
      >
        <div class="account-entry-intro-inner">
          <NuxtLink to="/" class="account-entry-brand" prefetch-on="interaction"
            ><BrandLogo
          /></NuxtLink>
          <div>
            <p class="account-entry-eyebrow">
              <slot name="brand-eyebrow">The modern legal workspace</slot>
            </p>
            <h2 id="account-entry-product-heading">
              <slot name="brand-heading">
                From scattered documents to <span>court-ready bundles.</span>
              </slot>
            </h2>
            <p class="account-entry-product-description">
              <slot name="brand-description">
                Organize case documents, build structured legal bundles, and automate pagination,
                indexing, and bookmarks in one workspace.
              </slot>
            </p>
          </div>
          <PortalSignInWorkflow />
        </div>
      </section>
    </Teleport>
  </main>
</template>

<style scoped src="~/assets/css/account-entry.css"></style>
