<script setup lang="ts">
import type { TrialLocation } from '~~/shared/acquisition'
import { rememberTrial } from '~/utils/acquisition'
const props = defineProps<{ placement: TrialLocation; contentType?: 'guide_banner' }>()

let leaving = false
function startTrial(event: MouseEvent) {
  // Google's tag only forwards gtag() events. Plain dataLayer objects are dropped.
  const { gtag } = window as Window & { gtag?: (...args: unknown[]) => void }
  if (!gtag || event.defaultPrevented || event.button > 1) return

  const details = {
    cta_location: props.placement,
    ...(props.contentType ? { content_type: props.contentType } : {}),
  }
  if (event.button === 1 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
    gtag('event', 'start_trial_click', details)
    return
  }

  event.preventDefault()
  if (leaving) return
  leaving = true
  rememberTrial(props.placement)

  const href = (event.currentTarget as HTMLAnchorElement).href
  const timeout = 500
  const timer = window.setTimeout(leave, timeout)
  function leave() {
    window.clearTimeout(timer)
    if (!leaving) return
    leaving = false
    window.location.assign(href)
  }
  gtag('event', 'start_trial_click', {
    ...details,
    event_callback: leave,
    event_timeout: timeout,
  })
}
</script>

<template>
  <a class="trial-link" href="/sign-up" rel="noreferrer" @click="startTrial" @auxclick="startTrial">
    <slot />
  </a>
</template>
