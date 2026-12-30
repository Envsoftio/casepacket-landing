import { tabDestination } from '~/utils/tabNavigation'
import { revealPosition, tourProgress } from '~/utils/landing/tour'

export function useFeatureTour(count: number) {
  const track = useTemplateRef<HTMLElement>('track')
  const frame = useTemplateRef<HTMLElement>('frame')
  const bar = useTemplateRef<HTMLElement>('bar')
  const meter = useTemplateRef<HTMLElement>('meter')
  const tour = useTemplateRef<HTMLElement>('tour')
  const live = ref(false)
  const current = ref(0)
  const direction = ref(0)
  let tabs: HTMLButtonElement[] = []
  let layout: { start: number; step: number; height: number } | undefined
  let panel: { excess: number; fill: number; shift?: number } | undefined
  let tick = 0

  // CSS defines the pin offset and adds one interval of page height per feature.
  function readLayout() {
    if (!frame.value || !track.value) return
    const { height } = frame.value.getBoundingClientRect()
    const trackBox = track.value.getBoundingClientRect()
    const top = parseFloat(getComputedStyle(frame.value).top) || 0
    return {
      height,
      start: trackBox.top + window.scrollY - top,
      step: (trackBox.height - height) / count,
    }
  }

  function positionMeter() {
    const tab = tabs[current.value]
    const barWidth = bar.value?.clientWidth
    if (!tab || !barWidth || !meter.value) return
    // Move only the tab strip. Scrolling the document here would change the pinned panel.
    const strip = bar.value
    if (strip && strip.scrollWidth > barWidth) {
      // Align to whole tabs even when the viewport fits an even number of labels.
      const visible = Math.round(barWidth / tab.offsetWidth)
      const first = Math.max(0, current.value - Math.floor(visible / 2))
      strip.scrollTo({ left: tabs[first]?.offsetLeft ?? 0, behavior: 'auto' })
    }
    const width = tab.offsetWidth / barWidth
    meter.value.style.transform = `translateX(${tab.offsetLeft}px) scaleX(${width})`
  }

  function select(index: number, focus = false) {
    if (index !== current.value) {
      panel = undefined
      direction.value = Math.sign(index - current.value)
      current.value = index
      // Keep keyboard focus in step only when it is already in the tab list.
      if (bar.value?.contains(document.activeElement)) focus = true
    }
    if (focus) tabs[index]?.focus({ preventScroll: true })
  }

  function overflow() {
    if (!tour.value || !layout) return 0
    return Math.max(0, tour.value.offsetTop + tour.value.offsetHeight + 24 - layout.height)
  }

  function sync() {
    tick = 0
    if (!layout?.step) return
    const position = (window.scrollY - layout.start) / layout.step
    const { index, revealed, fill } = tourProgress(position, count)
    // Progress is clamped before and after the tour. Leave the DOM alone there.
    if (current.value === index && panel?.fill === fill) return
    select(index)
    // Measure after Vue swaps the panels, then reuse the geometry until a resize.
    nextTick(() => {
      if (current.value !== index) return
      if (!panel || !observer) {
        panel = { excess: overflow(), fill }
        positionMeter()
      } else panel.fill = fill
      meter.value?.style.setProperty('--fill', fill.toFixed(4))
      const shift = -Math.round(panel.excess * revealed)
      if (shift !== panel.shift) {
        panel.shift = shift
        tour.value?.style.setProperty('--shift', shift + 'px')
      }
    })
  }

  function requestSync() {
    if (!tick) tick = requestAnimationFrame(sync)
  }

  function scrollToPosition(position: number) {
    if (!layout?.step) return
    window.scrollTo({ top: layout.start + layout.step * position, behavior: 'instant' })
    cancelAnimationFrame(tick)
    sync()
  }

  function measure() {
    const old = layout
    panel = undefined
    layout = readLayout()
    if (old?.step && layout?.step && Math.abs(old.step - layout.step) > 1) {
      const position = (window.scrollY - old.start) / old.step
      if (position >= 0 && position < count) {
        scrollToPosition(position)
        return
      }
    }
    requestSync()
  }

  function seek(index: number, focus = false, preview = false) {
    select(index, focus)
    positionMeter()
    nextTick(() => {
      if (!live.value || current.value !== index) return
      layout = readLayout()
      // Leave a reading pause at each end of an overflowing panel.
      const fraction = overflow() ? (preview ? 0.84 : 0.12) : 0.35
      scrollToPosition(index + fraction)
    })
  }

  function onTabKey(event: KeyboardEvent, index: number) {
    const target = tabDestination(event, index, count)
    if (target !== undefined) seek(target, true)
  }

  // A keyboard user can tab into a clipped example without scrolling first.
  function revealControl(event: FocusEvent) {
    const target = event.target
    if (target instanceof HTMLElement && target.matches(':focus-visible')) revealElement(target)
  }

  function revealElement(target: HTMLElement) {
    if (!target.isConnected || !target.getClientRects().length) return
    const excess = overflow()
    if (!excess || !frame.value || !tour.value || !bar.value) return
    const box = target.getBoundingClientRect()
    const top = bar.value.getBoundingClientRect().bottom + 12
    const bottom = Math.min(window.innerHeight, frame.value.getBoundingClientRect().bottom) - 12
    const delta =
      box.top < top || box.height > bottom - top ? box.top - top : Math.max(0, box.bottom - bottom)
    if (!delta) return
    const shift =
      tour.value.offsetTop +
      frame.value.getBoundingClientRect().top -
      tour.value.getBoundingClientRect().top
    scrollToPosition(revealPosition(current.value, (shift + delta) / excess))
  }

  let observer: ResizeObserver | undefined
  let events: AbortController | undefined
  onMounted(() => {
    if (!bar.value) return
    tabs = Array.from(bar.value.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
    live.value = true
    events = new AbortController()
    const { signal } = events
    window.addEventListener('scroll', requestSync, { signal, passive: true })
    window.addEventListener('resize', measure, { signal })
    window.addEventListener('pageshow', measure, { signal })
    if ('ResizeObserver' in window) {
      observer = new ResizeObserver(measure)
      for (const element of [
        track.value,
        frame.value,
        bar.value,
        tour.value,
        document.querySelector('.mast'),
        document.querySelector('.hero'),
        document.getElementById('product-title'),
      ]) {
        if (element) observer.observe(element)
      }
    }
    nextTick(measure)
  })

  onBeforeUnmount(() => {
    events?.abort()
    observer?.disconnect()
    cancelAnimationFrame(tick)
  })

  return { live, current, direction, seek, onTabKey, revealControl, revealElement }
}
