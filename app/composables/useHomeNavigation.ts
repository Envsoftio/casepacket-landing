type TabSection = { navigate: (hash: string, focus: boolean) => boolean }

export function useHomeNavigation(
  features: Readonly<Ref<TabSection | null>>,
  practice: Readonly<Ref<TabSection | null>>,
) {
  const route = useRoute()
  const router = useRouter()
  let frame = 0
  let clicked = ''

  // The browser cannot infer a position inside a sticky track from a tab's
  // bounding box. Seek once the route and the measured frame are both ready.
  function follow(hash: string, initial = false) {
    cancelAnimationFrame(frame)
    if (!hash) return
    frame = requestAnimationFrame(() => {
      const focus = clicked === hash
      clicked = ''
      if (features.value?.navigate(hash, focus)) return
      // A direct panel link may point into a hidden practice. Its tab is visible
      // before the selection changes, so it is the reliable scroll target.
      const destination = document.getElementById(hash.slice(1))
      const tabId = destination?.matches('[role="tabpanel"]')
        ? destination.getAttribute('aria-labelledby')
        : null
      const target = tabId ? document.getElementById(tabId) : destination
      if (!target) return
      const tab = practice.value?.navigate('#' + target.id, focus)
      if (!tab && focus) {
        if (target.tabIndex < 0) target.tabIndex = -1
        target.focus({ preventScroll: true })
      }
      if (initial || tabId) target.scrollIntoView({ behavior: 'instant' })
    })
  }

  function onClick(event: MouseEvent) {
    if (
      event.defaultPrevented ||
      event.button ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return
    if (!(event.target instanceof Element)) return
    const link = event.target.closest<HTMLAnchorElement>('a[href^="#"], a[href^="/#"]')
    if (!link?.hash) return
    event.preventDefault()
    clicked = link.hash
    if (route.hash === clicked) follow(clicked)
    void router.push({ hash: link.hash, query: route.query })
  }

  onMounted(() => follow(route.hash, true))
  watch(
    () => route.hash,
    (hash) => follow(hash),
    { flush: 'post' },
  )
  onBeforeUnmount(() => cancelAnimationFrame(frame))
  return onClick
}
