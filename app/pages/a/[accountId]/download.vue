<script setup lang="ts">
import { BookOpen, Download, ExternalLink } from '@lucide/vue'
import InstallationGuide from '~/components/portal/InstallationGuide.vue'
import { parseApiError } from '~/utils/api-error'
import {
  desktopDownloadPlatforms,
  isLinuxDownloadFormat,
  linuxDownloadFormats,
  windowsStoreUrl,
  type DesktopDownloadPlatform,
} from '~~/lib/desktop-download-platforms'

definePageMeta({
  layout: false,
  pageTransition: false,
})
const description = 'Get CasePacket for your computer and follow the installation steps.'
usePrivatePageSeo('Download and install', description)

const accountId = String(useRoute().params.accountId)
const accountPath = `/a/${accountId}`
const supportPath = `${accountPath}/tickets`
const downloadPath = `/api/accounts/${accountId}/download` as const
const { data, error, refresh, pending } = useDashboardFetch(downloadPath)
const downloadError = computed(() => (error.value ? parseApiError(error.value) : null))

function installerLabel(platform: DesktopDownloadPlatform, extension: string) {
  return isLinuxDownloadFormat(extension)
    ? linuxDownloadFormats[extension].label
    : desktopDownloadPlatforms[platform].label
}

function installerUrl(platform: DesktopDownloadPlatform, releaseTag: string, extension: string) {
  const query = new URLSearchParams({ releaseTag })
  if (extension === 'exe' || isLinuxDownloadFormat(extension)) query.set('format', extension)
  return `${downloadPath}/${platform}?${query}`
}
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="Download and install"
    :description="description"
  >
    <div class="portal-content customer-content customer-page">
      <div v-if="downloadError && downloadError.status !== 503" role="alert" class="portal-error">
        {{ downloadError.text }}
        <button type="button" class="portal-link ml-2" @click="refresh()">Try again</button>
      </div>
      <div v-else-if="data || error" class="installer-layout">
        <section class="customer-panel" aria-labelledby="download-heading">
          <header class="customer-panel-heading">
            <h2 id="download-heading" class="title-3">Download CasePacket</h2>
          </header>
          <div class="customer-panel-body installer-picker-body">
            <a
              :href="data?.windowsStoreUrl ?? windowsStoreUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="ui-button ui-button--primary installer-download-button"
            >
              <span class="ui-button__label">
                <ExternalLink :size="18" aria-hidden="true" />
                Get it from Microsoft Store<span class="sr-only"> (opens in a new tab)</span>
              </span>
            </a>
            <section
              class="grid gap-3 border-t border-casepacket-rule pt-4"
              aria-labelledby="direct-downloads-heading"
            >
              <h3 id="direct-downloads-heading" class="title-4">Direct downloads</h3>
              <div v-if="error" class="body-6" role="alert">
                We couldn’t load the direct downloads.
                <button type="button" class="portal-link ml-2" @click="refresh()">Try again</button>
              </div>
              <p v-else-if="!data?.installers.length" class="customer-muted body-6">
                There are no direct installers listed right now.
              </p>
              <template v-else>
                <div
                  v-for="installer in data.installers"
                  :key="`${installer.platform}-${installer.extension}`"
                  class="grid gap-1"
                >
                  <a
                    :href="
                      installerUrl(installer.platform, installer.releaseTag, installer.extension)
                    "
                    class="ui-button ui-button--secondary installer-download-button"
                  >
                    <span class="ui-button__label">
                      <Download :size="18" class="shrink-0" aria-hidden="true" />
                      {{ installer.platform === 'linux-x64' ? 'Download' : 'Download for' }}
                      {{ installerLabel(installer.platform, installer.extension) }}
                      <template v-if="installer.extension === 'exe'"> (.exe)</template>
                    </span>
                  </a>
                  <p class="customer-muted body-6">
                    {{ installer.requirements }} · Version {{ installer.version }}
                  </p>
                </div>
              </template>
            </section>
          </div>
        </section>
        <section class="customer-panel installation-guide" aria-labelledby="install-heading">
          <header class="customer-panel-heading installation-guide-heading">
            <BookOpen :size="24" aria-hidden="true" />
            <h2 id="install-heading" class="heading-6">How to install</h2>
          </header>
          <InstallationGuide
            :installer="{
              platform: 'windows-x64',
              storeUrl: data?.windowsStoreUrl ?? windowsStoreUrl,
            }"
            :support-path="supportPath"
          />
          <details
            v-for="installer in data?.installers"
            :key="`${installer.platform}-${installer.extension}`"
            class="mx-4 mb-4 border-t border-casepacket-rule pt-4 md:mx-6 md:mb-6"
          >
            <summary class="title-4 cursor-pointer">
              {{ installer.platform.startsWith('macos-') ? 'Install on a' : 'Install' }}
              {{ installerLabel(installer.platform, installer.extension) }}
              <template v-if="installer.extension === 'exe'"> from the .exe</template>
            </summary>
            <p class="customer-muted body-6 mt-2">Requires {{ installer.requirements }}.</p>
            <InstallationGuide :installer="installer" :support-path="supportPath" />
          </details>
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
