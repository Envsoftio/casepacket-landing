<script setup lang="ts">
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const video = useTemplateRef<HTMLVideoElement>('video')
const playbackFailed = ref(false)
const demoUrl = '/home/CasePacket-Explainer.mp4'
let opener: HTMLElement | undefined

function open(trigger: HTMLElement) {
  const modal = dialog.value
  const player = video.value
  if (!modal || !player || modal.open) return

  opener = trigger
  const root = document.documentElement
  root.style.setProperty('--scrollbar', window.innerWidth - root.clientWidth + 'px')
  modal.showModal()

  // Assign the source once, on user activation. Reopening resumes the same player.
  if (!player.src) {
    player.poster = '/home/CasePacket-poster.webp'
    player.src = demoUrl
  }
  player.play().catch((error) => {
    // Browsers can require a second tap on the native controls.
    if (error.name === 'NotSupportedError') playbackFailed.value = true
  })
}

function onClose() {
  // The close event can arrive after the user has reopened the dialog.
  if (!dialog.value || dialog.value.open) return
  video.value?.pause()
  document.documentElement.style.removeProperty('--scrollbar')
  opener?.focus({ preventScroll: true })
  opener = undefined
}

onBeforeUnmount(() => {
  if (!opener) return
  opener = undefined
  dialog.value?.close()
  onClose()
})

defineExpose({ open })
</script>

<template>
  <dialog
    id="demo"
    ref="dialog"
    class="navy"
    aria-labelledby="demo-title"
    @click.self="dialog?.close()"
    @close="onClose"
  >
    <div class="demo-bar">
      <h2 id="demo-title">CasePacket demo</h2>
      <button type="button" aria-label="Close video" autofocus @click="dialog?.close()">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19" /></svg>
      </button>
    </div>
    <video
      ref="video"
      controls
      playsinline
      preload="none"
      width="1920"
      height="1080"
      aria-labelledby="demo-title"
      @error="playbackFailed = true"
      @playing="playbackFailed = false"
    >
      <track kind="captions" src="/home/CasePacket-en.vtt" srclang="en" label="English" />
    </video>
    <p role="status" :hidden="!playbackFailed">
      Video playback is unavailable.
      <a class="ui-prose-link" :href="demoUrl" download="CasePacket-Explainer.mp4"
        >Download the demo</a
      >
    </p>
  </dialog>
</template>
