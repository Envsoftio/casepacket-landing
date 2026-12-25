import { playMotion } from '~/composables/useMotion'

export function useReportTabs() {
  const sectionTabs = ref<{ $el: HTMLElement }>()
  let indicatorMotion: Animation | undefined

  async function moveTabIndicator() {
    if (!document.documentElement.classList.contains('motion-ready')) return
    const current = () => sectionTabs.value?.$el.querySelector('[role="tab"][aria-selected="true"]')
    const previous = current()?.getBoundingClientRect()
    await nextTick()
    const selected = current()
    if (!previous || !selected) return
    const next = selected.getBoundingClientRect()
    indicatorMotion?.cancel()
    if (!next.width || (previous.left === next.left && previous.top === next.top)) return
    // Wrapped tabs should never draw the underline across another label.
    if (Math.abs(previous.bottom - next.bottom) > 1) {
      indicatorMotion = playMotion(selected, [{ opacity: 0 }, { opacity: 1 }], 150, '::after')
      return
    }
    indicatorMotion = playMotion(
      selected,
      [
        {
          translate: `${previous.left - next.left}px`,
          scale: `${previous.width / next.width} 1`,
        },
        { translate: 'none', scale: 'none' },
      ],
      200,
      '::after',
    )
  }

  onBeforeUnmount(() => indicatorMotion?.cancel())
  return { sectionTabs, moveTabIndicator }
}
