export function useHomeMotion(page: Readonly<Ref<HTMLElement | null>>) {
  const paused = useState('home-motion-paused', () => false)
  let arrivals: IntersectionObserver | undefined

  onMounted(() => {
    if (!('IntersectionObserver' in window)) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    arrivals = new IntersectionObserver(
      (entries) => {
        let delay = 0
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue
          arrivals?.unobserve(target)
          if (paused.value || reduced.matches || target.contains(document.activeElement)) continue
          if (target instanceof HTMLLIElement) {
            target.style.setProperty('--delay', delay + 'ms')
            delay += 68
          }
          target.classList.add('arrived')
        }
      },
      { rootMargin: '0px 0px -6% 0px' },
    )
    page.value
      ?.querySelectorAll('.bundle, .demo-preview, .timeline li, .sample-link')
      .forEach((element) => arrivals?.observe(element))
  })

  onBeforeUnmount(() => arrivals?.disconnect())
  return paused
}
