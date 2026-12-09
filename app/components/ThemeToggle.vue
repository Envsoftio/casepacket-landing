<script setup lang="ts">
import { Moon, Sun } from '@lucide/vue'

const theme = useState<'light' | 'dark' | null>('casepacket-theme', () => null)
const label = computed(() => {
  if (theme.value === null) return 'Switch color theme'
  return theme.value === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
})

let currentTransition: ViewTransition | undefined
function changeTheme(event: MouseEvent) {
  const root = document.documentElement
  const apply = () => {
    theme.value = toggleCasePacketTheme()
  }
  if (
    currentTransition ||
    !root.classList.contains('motion-ready') ||
    !document.startViewTransition
  ) {
    if (currentTransition) {
      currentTransition.skipTransition()
      void currentTransition.updateCallbackDone.then(apply, apply)
    } else apply()
    return
  }

  const button = (event.currentTarget as HTMLButtonElement).getBoundingClientRect()
  const x = button.left + button.width / 2
  const y = button.top + button.height / 2
  root.style.setProperty('--theme-origin-x', x + 'px')
  root.style.setProperty('--theme-origin-y', y + 'px')
  root.style.setProperty(
    '--theme-radius',
    Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 'px',
  )
  root.setAttribute('data-theme-reveal', '')
  const transition = document.startViewTransition(apply)
  currentTransition = transition
  void transition.ready.catch(() => {})
  const cleanup = () => {
    root.removeAttribute('data-theme-reveal')
    currentTransition = undefined
  }
  void transition.finished.then(cleanup, cleanup)
}

onMounted(() => {
  theme.value = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
})
</script>
<template>
  <button
    type="button"
    class="theme-toggle"
    :aria-label="label"
    :title="label"
    @click="changeTheme"
  >
    <Sun class="icon icon-sun" aria-hidden="true" />
    <Moon class="icon icon-moon" aria-hidden="true" />
  </button>
</template>
