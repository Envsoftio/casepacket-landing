<script setup lang="ts">
const props = defineProps<{ placement?: 'guide' }>()
type TrialEvent = {
  placement?: 'guide'
  event: 'start_trial_click'
  eventCallback?: () => void
  eventTimeout?: number
}

let leaving = false
function startTrial(event: MouseEvent) {
  const dataLayer = (window as Window & { dataLayer?: TrialEvent[] }).dataLayer
  if (!dataLayer || event.defaultPrevented || event.button > 1) return

  const placement = props.placement ? { placement: props.placement } : {}
  if (event.button === 1 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
    dataLayer.push({ ...placement, event: 'start_trial_click' })
    return
  }

  event.preventDefault()
  if (leaving) return
  leaving = true

  const href = (event.currentTarget as HTMLAnchorElement).href
  const timeout = 500
  const timer = window.setTimeout(leave, timeout)
  function leave() {
    window.clearTimeout(timer)
    if (!leaving) return
    leaving = false
    window.location.assign(href)
  }
  dataLayer.push({
    ...placement,
    event: 'start_trial_click',
    eventCallback: leave,
    eventTimeout: timeout,
  })
}
</script>

<template>
  <a class="trial-link" href="/sign-up" rel="noreferrer" @click="startTrial" @auxclick="startTrial">
    <slot />
  </a>
</template>
