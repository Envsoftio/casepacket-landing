<script setup lang="ts">
import { Apple, ArrowRight, Check, ExternalLink, X } from '@lucide/vue'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import InstallationGuide from '~/components/portal/InstallationGuide.vue'
import { parseApiError } from '~/utils/api-error'
import { detectDesktopOs, detectDesktopPlatform } from '~/utils/detect-desktop-platform'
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

type DirectInstaller = NonNullable<typeof data.value>['installers'][number]
type InstallOption = {
  id: string
  label: string
  details?: string
  url?: string
  installer: DirectInstaller | { platform: 'windows-x64'; storeUrl: string }
}
type DesktopOs = NonNullable<ReturnType<typeof detectDesktopOs>>
const detectedOs = ref<DesktopOs>()
const detectedPlatform = ref<DesktopDownloadPlatform>()
const activeOption = shallowRef<InstallOption>()
const guideOpen = ref(false)
let guideTrigger: HTMLElement | undefined

onMounted(async () => {
  detectedOs.value = detectDesktopOs(navigator)
  detectedPlatform.value = await detectDesktopPlatform(navigator)
})

const groups = computed(() => {
  const windows: InstallOption = {
    id: 'windows-store',
    label: 'Microsoft Store',
    installer: {
      platform: 'windows-x64',
      storeUrl: data.value?.windowsStoreUrl ?? windowsStoreUrl,
    },
  }
  const directOptions = (data.value?.installers ?? [])
    .filter(({ platform }) => platform !== 'windows-x64')
    .map((installer): InstallOption => {
      const { platform, releaseTag, extension, requirements, version } = installer
      const query = new URLSearchParams({ releaseTag })
      if (isLinuxDownloadFormat(extension)) query.set('format', extension)
      return {
        id: `${platform}-${extension}`,
        label: isLinuxDownloadFormat(extension)
          ? linuxDownloadFormats[extension].label
          : desktopDownloadPlatforms[platform].label,
        details: `${requirements} · Version ${version}`,
        url: `${downloadPath}/${platform}?${query}`,
        installer,
      }
    })
  const platforms: { os: DesktopOs; label: string; options: InstallOption[] }[] = [
    { os: 'windows', label: 'Windows', options: [windows] },
    {
      os: 'macos',
      label: 'macOS',
      options: directOptions
        .filter(({ installer }) => installer.platform.startsWith('macos-'))
        .sort((a, b) => Number(isRecommended(b)) - Number(isRecommended(a))),
    },
    {
      os: 'linux',
      label: 'Linux',
      options: directOptions.filter(({ installer }) => installer.platform === 'linux-x64'),
    },
  ]
  return platforms
    .filter(({ options }) => options.length)
    .sort((a, b) => Number(b.os === detectedOs.value) - Number(a.os === detectedOs.value))
})

function isRecommended(option: InstallOption) {
  return (
    option.installer.platform !== 'linux-x64' &&
    option.installer.platform === detectedPlatform.value
  )
}

function showGuide(event: MouseEvent, option: InstallOption) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  guideTrigger = event.currentTarget as HTMLElement
  activeOption.value = option
  guideOpen.value = true
}

function restoreGuideFocus(event: Event) {
  if (!guideTrigger?.isConnected) return
  event.preventDefault()
  guideTrigger.focus()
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
        <div class="installer-groups">
          <section
            v-for="group in groups"
            :key="group.os"
            class="customer-panel installer-group"
            :class="{ 'is-detected': group.os === detectedOs }"
            :aria-labelledby="`installer-heading-${group.os}`"
          >
            <header class="installer-group-heading">
              <span class="installer-platform-icon" aria-hidden="true">
                <Apple v-if="group.os === 'macos'" :size="22" />
                <svg v-else-if="group.os === 'windows'" width="21" height="21" viewBox="0 0 24 24">
                  <path fill="currentColor" d="M2 2h9v9H2zm11 0h9v9h-9zM2 13h9v9H2zm11 0h9v9h-9z" />
                </svg>
                <svg
                  v-else
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.7"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path
                    d="M7.8 8.5v-2a4.2 4.2 0 0 1 8.4 0v2c0 1.8 3.4 4.3 3.4 8.1l-2.5-1.4c0 1.4-.3 2.7-1 3.7l2.2 1.2a.7.7 0 0 1-.3 1.3h-2.7l-1.7-1.1h-3.2l-1.7 1.1H6a.7.7 0 0 1-.3-1.3l2.2-1.2c-.7-1-1-2.3-1-3.7l-2.5 1.4c0-3.8 3.4-6.3 3.4-8.1Z"
                  />
                  <path d="M10.4 6h.1m3 0h.1M10.2 8.5l1.8 1.2 1.8-1.2" />
                </svg>
              </span>
              <h2 :id="`installer-heading-${group.os}`" class="title-3">{{ group.label }}</h2>
              <span v-if="group.os === detectedOs" class="installer-device-badge caption-4">
                <Check :size="14" aria-hidden="true" />
                Detected on this device
              </span>
            </header>
            <ul class="installer-builds">
              <li v-for="option in group.options" :key="option.id" class="installer-build">
                <div class="installer-build-info">
                  <span class="title-4">
                    {{ option.label }}
                    <span
                      v-if="group.os === 'macos' && isRecommended(option)"
                      class="installer-match caption-4"
                    >
                      Recommended
                    </span>
                  </span>
                  <p v-if="option.details" class="customer-muted body-6">{{ option.details }}</p>
                </div>
                <component
                  :is="option.url ? 'a' : 'button'"
                  :href="option.url"
                  :type="option.url ? undefined : 'button'"
                  class="ui-button installer-action"
                  :class="isRecommended(option) ? 'ui-button--primary' : 'ui-button--secondary'"
                  aria-haspopup="dialog"
                  @click="showGuide($event, option)"
                >
                  <span class="ui-button__label">
                    Install<span class="sr-only">
                      {{ option.url ? option.label : 'for Windows' }}</span
                    >
                    <ArrowRight :size="16" aria-hidden="true" />
                  </span>
                </component>
              </li>
            </ul>
          </section>
          <div v-if="error" class="body-6" role="alert">
            We couldn’t load the Mac and Linux downloads.
            <button type="button" class="portal-link ml-2" @click="refresh()">Try again</button>
          </div>
          <p v-else-if="groups.length === 1" class="customer-muted body-6">
            Mac and Linux downloads are currently unavailable.
          </p>
        </div>
        <aside
          v-if="groups.some(({ os }) => os === 'macos')"
          class="installer-chip-help"
          aria-labelledby="mac-installer-heading"
        >
          <h2 id="mac-installer-heading" class="title-4">Which Mac installer?</h2>
          <p class="body-6 customer-muted">
            Open the Apple menu and choose <strong>About This Mac</strong>. Check for an Apple chip
            or an Intel processor.
          </p>
        </aside>
      </div>

      <DialogRoot v-model:open="guideOpen">
        <DialogPortal>
          <DialogOverlay class="installation-dialog-overlay" />
          <DialogContent
            v-if="activeOption"
            class="customer-portal installation-dialog"
            @close-auto-focus="restoreGuideFocus"
          >
            <header class="installation-dialog-heading">
              <div>
                <DialogTitle class="heading-6">Install CasePacket</DialogTitle>
                <DialogDescription class="body-6 customer-muted">
                  {{ activeOption.label }}
                </DialogDescription>
              </div>
              <DialogClose class="portal-icon-button" aria-label="Close installation guide">
                <X :size="20" aria-hidden="true" />
              </DialogClose>
            </header>
            <div class="installation-dialog-feedback">
              <a
                v-if="'storeUrl' in activeOption.installer"
                :href="activeOption.installer.storeUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="ui-button ui-button--primary"
              >
                <span class="ui-button__label">
                  Open Microsoft Store<span class="sr-only"> (opens in a new tab)</span>
                  <ExternalLink :size="16" aria-hidden="true" />
                </span>
              </a>
              <template v-else>
                <p class="body-6">Check your browser’s downloads for the installer.</p>
                <a :href="activeOption.url" class="ui-action-link body-6">Download again</a>
              </template>
            </div>
            <div
              class="installation-dialog-body"
              role="region"
              aria-label="Installation steps"
              tabindex="0"
            >
              <InstallationGuide :installer="activeOption.installer" :support-path="supportPath" />
            </div>
          </DialogContent>
        </DialogPortal>
      </DialogRoot>
      <NuxtLink :to="`${accountPath}/overview`" class="customer-back-link ui-action-link body-6">
        Back to Home
      </NuxtLink>
    </div>
  </NuxtLayout>
</template>
