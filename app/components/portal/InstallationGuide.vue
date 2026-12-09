<script setup lang="ts">
import type { DesktopDownloadPlatform } from '~~/lib/desktop-download-platforms'

const props = defineProps<{
  installer: {
    platform: DesktopDownloadPlatform
    extension: string
    notarized: boolean | null
    unsigned: boolean
    macAppBundle?: string
  }
  supportPath: string
}>()

const isMac = computed(() => props.installer.platform.startsWith('macos-'))
const warningHeading = useId()
const macAppBundle = computed(() => props.installer.macAppBundle ?? 'CasePacket.app')
const macTerminalCommands = computed(
  () => `xattr -dr com.apple.quarantine "/Applications/${macAppBundle.value}"
open "/Applications/${macAppBundle.value}"`,
)
</script>

<template>
  <div class="installation-guide-body">
    <template v-if="isMac">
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
    <ol v-else-if="installer.platform === 'linux-x64'" class="installation-steps body-6">
      <li><strong>Download the .AppImage file.</strong></li>
      <li><strong>Allow the file to run as a program.</strong></li>
      <li><strong>Open the downloaded app.</strong></li>
    </ol>
    <ol v-else class="installation-steps body-6">
      <li>
        <strong>Open the downloaded .{{ installer.extension }} file.</strong>
        <section
          v-if="installer.unsigned"
          class="installation-warning body-6"
          :aria-labelledby="warningHeading"
        >
          <h3 :id="warningHeading" class="title-3">If you see “Windows protected your PC”</h3>
          <p><strong>Continue only if you downloaded the installer here and trust it.</strong></p>
          <ol class="installation-steps">
            <li>Select <strong>More info</strong>.</li>
            <li>Check that the app name matches the file you downloaded.</li>
            <li>Select <strong>Run anyway</strong>.</li>
          </ol>
        </section>
      </li>
      <li><strong>Follow the installation wizard.</strong></li>
      <li>
        <strong>Open the installed app from the Start menu.</strong>
        <span>Sign in with the same email address you used here.</span>
      </li>
    </ol>
  </div>
</template>
