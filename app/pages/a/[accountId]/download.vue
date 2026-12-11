<script setup lang="ts">
import { BookOpen, Download, X, Laptop, Monitor, Terminal } from '@lucide/vue'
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
import {
  desktopDownloadPlatforms,
  type DesktopDownloadPlatform,
} from '~~/lib/desktop-download-platforms'
import { parseApiError } from '~/utils/api-error'
import { detectDesktopPlatform } from '~/utils/detect-desktop-platform'

definePageMeta({
  layout: false,
  pageTransition: false,
})
usePrivatePageSeo('Download and install', 'Download CasePacket and follow the installation guide.')

const accountId = String(useRoute().params.accountId)
const accountPath = `/a/${accountId}`
const downloadPath = `/api/accounts/${accountId}/download` as const
const { data, error, refresh, pending } = useDashboardFetch(downloadPath)
const detectedPlatform = ref<DesktopDownloadPlatform>()
const selectedPlatform = ref<DesktopDownloadPlatform>()
const recommendedInstaller = computed(() =>
  data.value?.installers.find((entry) => entry.platform === detectedPlatform.value),
)
const installers = computed(() => {
  const entries = data.value?.installers ?? []
  const recommended = recommendedInstaller.value
  return recommended ? [recommended, ...entries.filter((entry) => entry !== recommended)] : entries
})
const installer = computed(() =>
  selectedPlatform.value
    ? installers.value.find((entry) => entry.platform === selectedPlatform.value)
    : recommendedInstaller.value,
)
const hasMacInstaller = computed(() =>
  installers.value.some((entry) => entry.platform.startsWith('macos-')),
)
const downloadLabel = computed(() =>
  installer.value
    ? `Download for ${desktopDownloadPlatforms[installer.value.platform].label}`
    : 'Download installer',
)
const supportPath = `${accountPath}/tickets`
const downloadButton = useTemplateRef<HTMLButtonElement>('downloadButton')
const installDialogOpen = ref(false)
const requestedInstaller = shallowRef<NonNullable<typeof installer.value>>()
const busy = ref(false)
const downloadError = shallowRef<ReturnType<typeof parseApiError>>()
const downloadRequested = ref(false)

onMounted(async () => {
  detectedPlatform.value = await detectDesktopPlatform(navigator)
})

watch(
  () => installer.value?.platform,
  () => {
    downloadError.value = undefined
    downloadRequested.value = false
  },
)

function download() {
  if (!installer.value || busy.value) return
  requestedInstaller.value = installer.value
  installDialogOpen.value = true
  return requestDownload()
}

function restoreDownloadFocus(event: Event) {
  if (!downloadButton.value) return
  event.preventDefault()
  downloadButton.value.focus()
}

async function requestDownload() {
  if (!requestedInstaller.value || busy.value) return
  const { platform, version, releaseTag } = requestedInstaller.value
  busy.value = true
  downloadError.value = undefined
  downloadRequested.value = false
  try {
    const { url } = await $fetch(downloadPath, {
      method: 'POST',
      body: { platform, version, releaseTag },
    })
    const link = document.createElement('a')
    link.href = url
    link.rel = 'noreferrer'
    link.click()
    downloadRequested.value = true
  } catch (cause) {
    downloadError.value = parseApiError(cause)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="Download and install"
    description="Choose your installer and follow the steps for your computer."
  >
    <div class="portal-content customer-content customer-page">
      <div v-if="error" role="alert" class="portal-error">
        {{ parseApiError(error).text }}
        <button type="button" class="portal-link ml-2" @click="refresh()">Try again</button>
      </div>
      <div
        v-else-if="pending && !data"
        class="customer-loading-panel"
        role="status"
        aria-busy="true"
      >
        <span class="sr-only">Loading installers</span>
      </div>
      <template v-else-if="installers.length">
        <div class="installer-layout">
          <section class="customer-panel" aria-labelledby="installer-heading">
            <header class="customer-panel-heading">
              <h2 id="installer-heading" class="title-3">Choose your installer</h2>
              <a
                v-if="installer"
                href="#install-heading"
                class="installer-guide-link ui-action-link body-6"
              >
                View installation steps
              </a>
            </header>
            <div class="customer-panel-body installer-picker-body">
              <p v-if="detectedPlatform && !recommendedInstaller" class="body-6 customer-muted">
                The installer for {{ desktopDownloadPlatforms[detectedPlatform].label }} is
                unavailable. You can still download an installer for another computer.
              </p>
              <fieldset class="installer-options" :disabled="busy">
                <legend class="sr-only">Available installers</legend>
                <label
                  v-for="option in installers"
                  :key="option.platform"
                  class="installer-option"
                  :class="{ 'is-selected': installer?.platform === option.platform }"
                >
                  <input
                    type="radio"
                    name="installer-platform"
                    :value="option.platform"
                    :checked="installer?.platform === option.platform"
                    :aria-labelledby="`installer-label-${option.platform}`"
                    :aria-describedby="
                      option === recommendedInstaller ? 'installer-recommendation' : undefined
                    "
                    @change="selectedPlatform = option.platform"
                  />
                  <component
                    :is="
                      option.platform.startsWith('macos-')
                        ? Laptop
                        : option.platform === 'linux-x64'
                          ? Terminal
                          : Monitor
                    "
                    class="installer-platform-icon"
                    :size="18"
                    aria-hidden="true"
                  />
                  <span class="installer-option-label">
                    <span :id="`installer-label-${option.platform}`" class="title-4">
                      {{ desktopDownloadPlatforms[option.platform].label }}
                    </span>
                    <span
                      v-if="option === recommendedInstaller"
                      id="installer-recommendation"
                      class="installer-recommendation caption-4"
                    >
                      Recommended for this computer
                    </span>
                  </span>
                  <span class="installer-extension caption-5">.{{ option.extension }}</span>
                </label>
              </fieldset>
              <dl
                v-if="installer"
                class="customer-key-values installer-selection body-6"
                aria-live="polite"
              >
                <div>
                  <dt>Version</dt>
                  <dd>{{ installer.version }}</dd>
                </div>
                <div>
                  <dt>Build</dt>
                  <dd>{{ installer.releaseTag }}</dd>
                </div>
                <div>
                  <dt>Requirements</dt>
                  <dd>{{ installer.requirements }}</dd>
                </div>
              </dl>
              <button
                ref="downloadButton"
                type="button"
                class="ui-button ui-button--primary installer-download-button"
                :disabled="!installer"
                :aria-disabled="busy || !installer"
                :aria-busy="busy"
                aria-haspopup="dialog"
                @click="download"
              >
                <span class="ui-button__label" :aria-hidden="busy">
                  <Download :size="18" aria-hidden="true" />
                  {{ downloadLabel }}
                </span>
                <span class="ui-button__progress">Preparing download…</span>
              </button>
              <p v-if="downloadError && !installDialogOpen" class="portal-error" role="alert">
                {{ downloadError.text }}
              </p>
              <p
                v-if="downloadRequested && !installDialogOpen"
                role="status"
                class="customer-muted body-6"
              >
                Check your browser’s downloads for the installer.
              </p>
            </div>
          </section>
          <section
            v-if="installer"
            class="customer-panel installation-guide"
            aria-labelledby="install-heading"
          >
            <header class="customer-panel-heading installation-guide-heading">
              <BookOpen :size="24" aria-hidden="true" />
              <div>
                <h2 id="install-heading" class="heading-6" tabindex="-1">How to install</h2>
                <p class="body-6 customer-muted">
                  {{ desktopDownloadPlatforms[installer.platform].label }}
                </p>
              </div>
            </header>
            <InstallationGuide :installer="installer" :support-path="supportPath" />
          </section>
          <aside class="customer-page-aside installer-help ui-card">
            <section
              v-if="hasMacInstaller && (!installer || installer.platform.startsWith('macos-'))"
              aria-labelledby="mac-help-heading"
            >
              <h2 id="mac-help-heading" class="title-3">Which Mac installer?</h2>
              <p class="body-6">Open the Apple menu and choose <strong>About This Mac</strong>.</p>
              <dl class="installer-chip-help body-6">
                <div>
                  <dt>Chip</dt>
                  <dd>Choose Apple silicon.</dd>
                </div>
                <div>
                  <dt>Processor: Intel</dt>
                  <dd>Choose Mac with Intel.</dd>
                </div>
              </dl>
            </section>
            <section aria-labelledby="download-help-heading">
              <h2 id="download-help-heading" class="title-3">Installation help</h2>
              <p class="body-6">
                If your platform is missing or installation is still blocked, contact support.
              </p>
              <NuxtLink :to="supportPath" class="ui-action-link body-6">Contact support</NuxtLink>
            </section>
          </aside>
        </div>
      </template>
      <section v-else class="ui-card customer-empty" aria-labelledby="no-installers-heading">
        <h2 id="no-installers-heading" class="title-3">No installer is available right now</h2>
        <p class="body-6">Contact support for help getting the app.</p>
        <NuxtLink :to="supportPath" class="portal-button-secondary button-sm"
          >Contact support</NuxtLink
        >
      </section>
      <DialogRoot v-model:open="installDialogOpen">
        <DialogPortal>
          <DialogOverlay class="installation-dialog-overlay" />
          <DialogContent
            v-if="requestedInstaller"
            class="customer-portal installation-dialog"
            @close-auto-focus="restoreDownloadFocus"
          >
            <header class="installation-dialog-heading">
              <div>
                <DialogTitle class="heading-6">Install CasePacket</DialogTitle>
                <DialogDescription class="body-6 customer-muted">
                  {{ desktopDownloadPlatforms[requestedInstaller.platform].label }}
                </DialogDescription>
              </div>
              <DialogClose class="portal-icon-button" aria-label="Close installation guide">
                <X :size="20" aria-hidden="true" />
              </DialogClose>
            </header>
            <div v-if="downloadError" class="installation-dialog-feedback">
              <p class="portal-error" role="alert">{{ downloadError.text }}</p>
              <button
                v-if="downloadError.ambiguous || downloadError.status === 429"
                type="button"
                class="portal-link button-sm"
                @click="requestDownload"
              >
                Try download again
              </button>
            </div>
            <p v-else class="installation-dialog-feedback body-6" role="status">
              {{
                busy ? 'Preparing download…' : 'Check your browser’s downloads for the installer.'
              }}
            </p>
            <div
              class="installation-dialog-body"
              role="region"
              aria-label="Installation steps"
              tabindex="0"
            >
              <InstallationGuide :installer="requestedInstaller" :support-path="supportPath" />
            </div>
          </DialogContent>
        </DialogPortal>
      </DialogRoot>
      <NuxtLink :to="`${accountPath}/overview`" class="customer-back-link ui-action-link body-6"
        >Back to Home</NuxtLink
      >
    </div>
  </NuxtLayout>
</template>
