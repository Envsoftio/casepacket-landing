<script setup lang="ts">
import { Copy } from '@lucide/vue'
import type { DesktopDownloadPlatform } from '~~/lib/desktop-download-platforms'

const props = defineProps<{
  installer:
    | { platform: 'windows-x64'; storeUrl: string }
    | {
        platform: DesktopDownloadPlatform
        extension: string
        filename: string
        notarized: boolean | null
        macAppBundle?: string
      }
  supportPath: string
}>()

const isMac = computed(() => props.installer.platform.startsWith('macos-'))
const warningHeading = useId()
const macAppBundle = computed(() =>
  'macAppBundle' in props.installer
    ? (props.installer.macAppBundle ?? 'CasePacket.app')
    : 'CasePacket.app',
)
const macTerminalCommands = computed(
  () => `xattr -dr com.apple.quarantine "/Applications/${macAppBundle.value}"
open "/Applications/${macAppBundle.value}"`,
)

const linuxTerminalCommands = computed(() => {
  const installer = props.installer
  if ('storeUrl' in installer) return

  if (installer.extension === 'deb') return `sudo apt install ./${installer.filename}`
  if (installer.extension === 'AppImage') {
    return `chmod +x ${installer.filename}\n./${installer.filename}`
  }
})
const copyStatus = ref('')

async function copyLinuxCommands() {
  const commands = linuxTerminalCommands.value
  if (!commands) return

  try {
    await navigator.clipboard.writeText(commands)
    copyStatus.value = 'Copied to clipboard.'
  } catch {
    copyStatus.value = 'Couldn’t copy. Select the text above to copy it manually.'
  }
}
</script>

<template>
  <div class="installation-guide-body">
    <ol v-if="'storeUrl' in installer" class="installation-steps body-6">
      <li><strong>Open CasePacket in the Microsoft Store.</strong></li>
      <li>Select <strong>Get</strong> or <strong>Install</strong>.</li>
      <li>
        <strong>Open CasePacket from the Start menu.</strong>
        <span>Sign in with the same email address you used here.</span>
      </li>
    </ol>
    <template v-else-if="isMac">
      <ol class="installation-steps body-6">
        <li>
          <strong>Open the downloaded .{{ installer.extension }} file.</strong>
        </li>
        <li>
          <strong>Drag {{ macAppBundle }} to Applications.</strong>
        </li>
        <li><strong>Open CasePacket from Applications.</strong></li>
      </ol>
      <section
        v-if="installer.notarized === false"
        class="installation-warning body-6"
        :aria-labelledby="warningHeading"
      >
        <h3 :id="warningHeading" class="title-3">If macOS blocks the app</h3>
        <p>This build is unsigned. <strong>Continue only if you trust this copy.</strong></p>
        <div class="installation-method">
          <h4 class="title-4">Open through System Settings</h4>
          <ol class="installation-steps">
            <li>Try opening {{ macAppBundle }} from <strong>Applications</strong>.</li>
            <li>Go to <strong>System Settings → Privacy &amp; Security</strong>.</li>
            <li>Select <strong>Open Anyway</strong>, then confirm with <strong>Open</strong>.</li>
          </ol>
        </div>
        <div class="installation-method">
          <h4 class="title-4">Run the app from Terminal</h4>
          <p>
            If macOS says the app is damaged, download a fresh copy first. Run these commands only
            for a trusted copy in Applications.
          </p>
          <p>
            Press <kbd>Command + Space</kbd> to open Spotlight. Type <strong>Terminal</strong> and
            press <kbd>Return</kbd>. Paste the commands below one at a time, pressing
            <kbd>Return</kbd> after each.
          </p>
          <pre><code>{{ macTerminalCommands }}</code></pre>
          <p>
            If the app still won’t open,
            <NuxtLink :to="supportPath" class="ui-prose-link">contact support</NuxtLink>.
          </p>
        </div>
      </section>
    </template>
    <ol v-else-if="installer.extension === 'exe'" class="installation-steps body-6">
      <li><strong>Open the downloaded .exe file.</strong> Follow the installer prompts.</li>
      <li>
        <strong>Open CasePacket from the Start menu.</strong>
        <span>Sign in with the same email address you used here.</span>
      </li>
    </ol>
    <ol v-else-if="linuxTerminalCommands" class="installation-steps body-6">
      <li v-if="installer.extension === 'deb'">
        <strong>Download the .deb file.</strong> Open a terminal in the download folder.
      </li>
      <li v-else><strong>Download the AppImage.</strong> Save it in a folder you can write to.</li>
      <li>
        <strong v-if="installer.extension === 'deb'">Install CasePacket.</strong>
        <template v-else>
          <strong>Make it executable and launch it.</strong> Open a terminal in that folder.
        </template>
        <pre><code>{{ linuxTerminalCommands }}</code></pre>
        <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <button
            type="button"
            class="ui-button ui-button--secondary ui-button--sm"
            @click="copyLinuxCommands"
          >
            <span class="ui-button__label">
              <Copy :size="14" aria-hidden="true" />
              {{ installer.extension === 'deb' ? 'Copy command' : 'Copy commands' }}
            </span>
          </button>
          <p role="status" class="customer-muted body-6">{{ copyStatus }}</p>
        </div>
      </li>
      <template v-if="installer.extension === 'deb'">
        <li>
          <strong>Open CasePacket from your applications menu.</strong>
          <span>Sign in with the same email address you used here.</span>
        </li>
        <li>
          <strong>Check for updates under Settings → Software updates.</strong>
          <span>Approve the system prompt when installing an update.</span>
          <span
            >If your copy has no update option, install the latest .deb using the command
            above.</span
          >
        </li>
      </template>
      <li v-else>
        <strong>Sign in with the same email address you used here.</strong>
        <span>Check for newer releases under Settings → Software updates.</span>
      </li>
    </ol>
  </div>
</template>
