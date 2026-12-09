<script setup lang="ts">
import { ArrowLeft, FileWarning } from '@lucide/vue'
import type { NuxtError } from '#app'
import { NO_INDEX } from '~~/scripts/discovery.mjs'
const props = defineProps<{ error: NuxtError }>()
useHead({ link: [{ rel: 'stylesheet', href: '/recovery.css' }] })
const requestUrl = useRequestURL()
const errorUrl = (props.error as NuxtError & { url?: string }).url
const path = errorUrl ? new URL(errorUrl, requestUrl.origin).pathname : requestUrl.pathname
const accountArea = /^\/(portal|internal|a|invite)(\/|$)/.test(path)
const reference = computed(() => {
  const data = props.error.data as { error?: { requestId?: unknown } } | undefined
  const id = data?.error?.requestId
  return typeof id === 'string' && /^req_[0-9a-f]{24}$/.test(id) ? id : ''
})
usePrivatePageSeo('Page unavailable', 'Return to CasePacket or try opening the page again.')
useResponseHeader('X-Robots-Tag').value = NO_INDEX
const homePath = accountArea ? '/portal' : '/'
const home = () => clearError({ redirect: homePath })
</script>
<template>
  <div class="recovery-page">
    <header class="recovery-toolbar">
      <NuxtLink :to="homePath" aria-label="CasePacket" @click.prevent="home"
        ><BrandLogo
      /></NuxtLink>
      <ThemeToggle />
    </header>
    <main class="recovery-main">
      <div class="recovery-card">
        <span class="recovery-icon"><FileWarning :size="32" aria-hidden="true" /></span>
        <p class="recovery-status">{{ error.statusCode || 500 }}</p>
        <h1>
          {{
            error.statusCode === 404
              ? 'We couldn’t find that page.'
              : 'This page could not be loaded.'
          }}
        </h1>
        <p class="recovery-copy">
          {{
            accountArea
              ? 'Return to your accounts and try opening the page again.'
              : 'Return to CasePacket and try again.'
          }}
        </p>
        <p v-if="reference" class="recovery-copy">Support reference: {{ reference }}</p>
        <a :href="homePath" class="recovery-action" @click.prevent="home">
          <ArrowLeft :size="16" aria-hidden="true" />
          {{ accountArea ? 'Your accounts' : 'Back to CasePacket' }}
        </a>
      </div>
    </main>
  </div>
</template>
