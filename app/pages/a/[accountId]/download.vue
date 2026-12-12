<script setup lang="ts">
import { BookOpen, ExternalLink } from '@lucide/vue'
import InstallationGuide from '~/components/portal/InstallationGuide.vue'
import { parseApiError } from '~/utils/api-error'

definePageMeta({
  layout: false,
  pageTransition: false,
})
usePrivatePageSeo('Download and install', 'Get CasePacket for Windows from the Microsoft Store.')

const accountId = String(useRoute().params.accountId)
const accountPath = `/a/${accountId}`
const supportPath = `${accountPath}/tickets`
const downloadPath = `/api/accounts/${accountId}/download` as const
const { data, error, refresh, pending } = useDashboardFetch(downloadPath)
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="Download and install"
    description="Get CasePacket for Windows from the Microsoft Store."
  >
    <div class="portal-content customer-content customer-page">
      <div v-if="error" role="alert" class="portal-error">
        {{ parseApiError(error).text }}
        <button type="button" class="portal-link ml-2" @click="refresh()">Try again</button>
      </div>
      <div v-else-if="data" class="installer-layout">
        <section class="customer-panel" aria-labelledby="download-heading">
          <header class="customer-panel-heading">
            <h2 id="download-heading" class="title-3">CasePacket for Windows</h2>
          </header>
          <div class="customer-panel-body installer-picker-body">
            <a
              :href="data.windowsStoreUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="ui-button ui-button--primary installer-download-button"
            >
              <span class="ui-button__label">
                <ExternalLink :size="18" aria-hidden="true" />
                Get it from Microsoft Store<span class="sr-only"> (opens in a new tab)</span>
              </span>
            </a>
          </div>
        </section>
        <section class="customer-panel installation-guide" aria-labelledby="install-heading">
          <header class="customer-panel-heading installation-guide-heading">
            <BookOpen :size="24" aria-hidden="true" />
            <h2 id="install-heading" class="heading-6">How to install</h2>
          </header>
          <InstallationGuide
            :installer="{ platform: 'windows-x64', storeUrl: data.windowsStoreUrl }"
            :support-path="supportPath"
          />
        </section>
        <aside
          class="customer-page-aside installer-help ui-card"
          aria-labelledby="download-help-heading"
        >
          <h2 id="download-help-heading" class="title-3">Installation help</h2>
          <NuxtLink :to="supportPath" class="ui-action-link body-6">Contact support</NuxtLink>
        </aside>
      </div>
      <NuxtLink :to="`${accountPath}/overview`" class="customer-back-link ui-action-link body-6"
        >Back to Home</NuxtLink
      >
    </div>
  </NuxtLayout>
</template>
