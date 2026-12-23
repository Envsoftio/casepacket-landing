const countTarget = '[data-countup], .part-pagination strong:first-of-type'
const observed = [
  '[data-reveal]',
  countTarget,
  '[data-draw]',
  '[data-marquee]',
  '[data-motion-loop]',
  '.casepacket-landing .section-heading',
  '.casepacket-landing [data-enter]',
].join(',')
const pointerEffects = '[data-spotlight],[data-tilt],[data-magnetic]'
const easing = 'cubic-bezier(.22,1,.36,1)'
const activeAnimations = new Set<Animation>()

export function useMotion() {
  const router = useRouter()
  const nuxt = useNuxtApp()
  let dispose: (() => void) | undefined

  onMounted(() => {
    const root = document.documentElement
    const app = document.getElementById('__nuxt')
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const finePointer = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 641px)')
    const lowPower = navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4
    const nativeTransitions = typeof document.startViewTransition === 'function'
    const events = new AbortController()
    let observer: IntersectionObserver | undefined
    let changes: MutationObserver | undefined
    let pointer: HTMLElement | null = null
    let frame = 0
    const currentNav = () =>
      app?.querySelector<HTMLAnchorElement>('.portal-sidebar .portal-nav-link[aria-current="page"]')
    let previousNav: { top: number; path: string } | undefined
    let fallbackFade = false
    const stopTrackingRoute = router.beforeEach((to, from) => {
      fallbackFade = !nativeTransitions && to.path !== from.path && to.meta.viewTransition !== false
      const link = !preference.matches && to.path !== from.path ? currentNav() : null
      previousNav =
        link && link.offsetWidth
          ? { top: link.getBoundingClientRect().top, path: link.pathname }
          : undefined
    })
    const stopAnimatingRoute = nuxt.hook('page:finish', () => {
      if (fallbackFade) {
        fallbackFade = false
        const content = app?.querySelector('main:not(.portal-shell-content)')
        if (content) playMotion(content, [{ opacity: 0.83 }, { opacity: 1 }])
      }
      const link = previousNav && currentNav()
      const previous = previousNav
      previousNav = undefined
      if (
        !link ||
        !previous ||
        link.pathname === previous.path ||
        !matchMedia('(min-width: 1024px)').matches
      )
        return
      const shift = previous.top - link.getBoundingClientRect().top
      if (shift)
        playMotion(
          link,
          [{ translate: '0 ' + shift + 'px' }, { translate: 'none' }],
          200,
          '::after',
        )
    })

    function clearPointer() {
      cancelAnimationFrame(frame)
      pointer?.removeAttribute('data-motion-pointer')
      pointer = null
    }

    function movePointer(event: PointerEvent) {
      if (!finePointer.matches || lowPower) return
      const target = (event.target as Element).closest<HTMLElement>(pointerEffects)
      if (pointer !== target) clearPointer()
      if (!target) return
      pointer = target
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const box = target.getBoundingClientRect()
        const x = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width))
        const y = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height))
        target.style.setProperty('--mx', x * 100 + '%')
        target.style.setProperty('--my', y * 100 + '%')
        target.style.setProperty('--tilt-x', (0.5 - y) * 12 + 'deg')
        target.style.setProperty('--tilt-y', (x - 0.5) * 12 + 'deg')
        target.style.setProperty('--magnet-x', (x - 0.5) * 5 + 'px')
        target.style.setProperty('--magnet-y', (y - 0.5) * 5 + 'px')
        target.setAttribute('data-motion-pointer', '')
      })
    }

    function visibility() {
      root.toggleAttribute('data-motion-paused', document.hidden)
      if (document.hidden) clearPointer()
    }

    function observeTree(node: Element) {
      if (node.matches(observed)) observer?.observe(node)
      node.querySelectorAll(observed).forEach((element) => observer?.observe(element))
    }

    function stop() {
      observer?.disconnect()
      changes?.disconnect()
      clearPointer()
      activeAnimations.forEach((animation) => animation.cancel())
    }

    function syncPreference() {
      stop()
      root.classList.toggle('motion-ready', !preference.matches)
      if (preference.matches || !app || !('IntersectionObserver' in window)) return

      observer = new IntersectionObserver(
        (entries, currentObserver) => {
          for (const { target, isIntersecting } of entries) {
            const loops = target.matches('[data-marquee], [data-motion-loop]')
            if (loops) target.toggleAttribute('data-motion-visible', isIntersecting)
            if (!isIntersecting) continue
            if (!target.hasAttribute('data-motion-entered')) {
              if (target.matches(countTarget)) {
                target.setAttribute('data-countup', '')
                const value = Number(target.textContent?.replaceAll(',', '').trim())
                if (Number.isSafeInteger(value) && value > 0 && value <= 999)
                  (target as HTMLElement).style.setProperty('--count-end', String(value))
              }
              target.setAttribute('data-motion-entered', '')
            }
            if (!loops) currentObserver.unobserve(target)
          }
        },
        { threshold: 0.05 },
      )
      observeTree(app)
      changes = new MutationObserver((records) => {
        for (const { addedNodes, removedNodes } of records) {
          for (const node of addedNodes) if (node instanceof Element) observeTree(node)
          for (const node of removedNodes) {
            if (!(node instanceof Element) || node.isConnected) continue
            observer?.unobserve(node)
            node.querySelectorAll(observed).forEach((element) => observer?.unobserve(element))
          }
        }
      })
      changes.observe(app, { childList: true, subtree: true })
    }

    const options = { signal: events.signal }
    preference.addEventListener('change', syncPreference, options)
    finePointer.addEventListener('change', clearPointer, options)
    document.addEventListener('visibilitychange', visibility, options)
    app?.addEventListener(
      'pointermove',
      (event) => {
        if (root.classList.contains('motion-ready') && !document.hidden) movePointer(event)
      },
      options,
    )
    app?.addEventListener('pointerleave', clearPointer, options)
    visibility()
    syncPreference()
    root.toggleAttribute('data-motion-low-power', lowPower)
    document.dispatchEvent(new Event('casepacket:motion-ready'))
    dispose = () => {
      events.abort()
      stopTrackingRoute()
      stopAnimatingRoute()
      stop()
      root.classList.remove('motion-ready')
      root.removeAttribute('data-motion-paused')
      root.removeAttribute('data-motion-low-power')
    }
  })

  onBeforeUnmount(() => dispose?.())
}

export function playMotion(
  element: Element,
  frames: Keyframe[],
  duration = 200,
  pseudoElement?: string,
) {
  if (!document.documentElement.classList.contains('motion-ready') || !element.animate) return
  const animation = element.animate(frames, { duration, easing, pseudoElement })
  activeAnimations.add(animation)
  const remove = () => activeAnimations.delete(animation)
  void animation.finished.then(remove, remove)
  return animation
}
