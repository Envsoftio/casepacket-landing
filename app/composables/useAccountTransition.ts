import type { RouteLocationNormalized } from 'vue-router'

// The layout stays mounted. Only the form and the captions change between routes.
export function useAccountTransition(
  entry: Readonly<Ref<HTMLElement | null>>,
  signup: Ref<boolean>,
) {
  const router = useRouter()
  const route = useRoute()

  onMounted(() => {
    const root = entry.value!
    const surface = root.querySelector<HTMLElement>('.panel-surface')!
    const captions = () =>
      root.querySelectorAll<HTMLElement>('#welcome-heading, .quick-signin, #policies')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const motion = new Set<Animation>()
    let leavingFor: RouteLocationNormalized | undefined
    let previous: { box: DOMRect; scroll: number } | undefined

    function play(
      element: Element,
      frames: PropertyIndexedKeyframes,
      timing: KeyframeAnimationOptions,
    ) {
      const animation = element.animate(frames, timing)
      motion.add(animation)
      if (timing.fill !== 'forwards') animation.onfinish = () => motion.delete(animation)
      return animation
    }

    function stop() {
      for (const animation of motion) animation.cancel()
      motion.clear()
      leavingFor = undefined
      previous = undefined
    }

    // Wait for the outgoing content to clear before Nuxt swaps the page.
    const removeGuard = router.beforeResolve(async (to, from) => {
      // Cancel a superseded exit, but freeze a partial entrance for a smooth reversal.
      if (leavingFor) stop()
      // Only signup changes the panel width and welcome caption.
      if (
        to.meta.layout !== 'account-access' ||
        (from.name === 'sign-up') === (to.name === 'sign-up')
      )
        return
      const content = root.querySelector('.panel-content')
      if (reduced.matches || document.hidden || !content?.animate) return

      leavingFor = to
      for (const animation of motion) animation.pause()
      const exit = { duration: 90, easing: 'ease-in', fill: 'forwards' } as const
      for (const caption of captions()) {
        if (caption.offsetWidth) play(caption, { opacity: 0 }, exit)
      }
      const outgoing = play(
        content,
        {
          opacity: 0,
          transform: `translateX(${signup.value ? 12 : -12}px)`,
        },
        exit,
      )
      try {
        await outgoing.finished
        previous = { box: surface.getBoundingClientRect(), scroll: window.scrollY }
      } catch {
        // A new navigation or a change in motion preference cancelled the exit.
      }
    })

    const removeAfter = router.afterEach((to, _from, failure) => {
      if (failure && to === leavingFor) stop()
    })

    watch(
      () => route.name,
      () => {
        const before = previous
        stop()
        window.scrollTo({ top: 0, behavior: 'instant' })
        root.querySelector('h1')?.focus({ preventScroll: true })
        if (!before || reduced.matches || document.hidden) return

        // Invert the layout change on the glass alone so the controls stay sharp.
        const after = surface.getBoundingClientRect()
        const dx = before.box.left - after.left
        const dy = before.box.top - after.top
        const sx = before.box.width / after.width
        const sy = before.box.height / after.height
        const radius = parseFloat(getComputedStyle(surface).borderTopLeftRadius)
        const resize = { duration: 330, easing: 'cubic-bezier(.22,.75,.2,1)' }
        const content = root.querySelector('.panel-content')!
        const rows = content.querySelectorAll(':scope > :not(form), form > *')
        const shifts = Array.from(rows, (row) => {
          const rect = row.getBoundingClientRect()
          const center = rect.top + rect.height / 2 - after.top
          return dy + (sy - 1) * center
        })
        play(
          surface,
          {
            transform: [`translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, 'none'],
            borderRadius: [`${radius / sx}px / ${radius / sy}px`, `${radius}px`],
          },
          resize,
        )
        rows.forEach((row, index) => {
          play(row, { transform: [`translateY(${shifts[index]}px)`, 'none'] }, resize)
        })
        play(
          content,
          {
            opacity: [0, 1],
            transform: [`translateX(${dx / 2 + (signup.value ? 14 : -14)}px)`, 'none'],
          },
          { duration: 245, delay: sy < 1 ? 55 : 0, easing: 'ease-out', fill: 'backwards' },
        )
        for (const caption of captions()) {
          if (caption.offsetWidth)
            play(
              caption,
              { opacity: [0, 1] },
              {
                duration: 190,
                delay: caption.id === 'policies' ? 120 : 0,
                fill: 'backwards',
              },
            )
        }

        // Smoothly restore the top of the scene from the bottom link on small screens.
        if (before.scroll) {
          for (const element of root.querySelectorAll('header, .landscape')) {
            if (getComputedStyle(element).position !== 'fixed') {
              play(element, { transform: [`translateY(${-before.scroll}px)`, 'none'] }, resize)
            }
          }
        }
      },
      { flush: 'post' },
    )

    reduced.addEventListener('change', stop)
    onBeforeUnmount(() => {
      removeGuard()
      removeAfter()
      reduced.removeEventListener('change', stop)
      stop()
    })
  })
}
