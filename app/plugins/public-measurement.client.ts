import { isGuideDocument } from '~~/shared/public-document-path.mjs'
import { rememberEntry } from '~/utils/acquisition'
import { publicEvent } from '~/utils/public-events'

const features = [
  'workflow',
  'product',
  'matter-workspace',
  'pdf-engine',
  'ocr',
  'ai-review',
  'production-tools',
  'document-generation',
  'automation',
  'volumes',
  'validation',
  'export',
  'local-processing',
]

export default defineNuxtPlugin((nuxt) => {
  // Only the production public document includes the inline gtag bootstrap.
  if (typeof (window as Window & { gtag?: unknown }).gtag !== 'function') return
  const { publicPagePaths } = useAppConfig()
  const isPublic = () =>
    publicPagePaths.includes(location.pathname) || isGuideDocument(location.pathname)
  if (!isPublic()) return
  rememberEntry()
  document.addEventListener(
    'click',
    (event) => {
      if (!isPublic() || !(event.target instanceof Element)) return
      const link = event.target.closest('a')
      if (!link) return
      if (link.protocol === 'mailto:') publicEvent('contact_click')
      if (link.hash === '#workflow' && link.origin === location.origin)
        publicEvent('workflow_click')
    },
    true,
  )

  if (!('IntersectionObserver' in window)) return
  let path = ''
  let stop: (() => void) | undefined
  function observe() {
    if (path === location.pathname) return
    stop?.()
    path = location.pathname
    if (!isPublic()) return
    const activePath = path
    const timers = new Map<Element, number>()
    const visible = new Set<Element>()
    const reports = new Map<Element, () => void>()
    function schedule(el: Element) {
      clearTimeout(timers.get(el))
      timers.delete(el)
      if (document.hidden || !visible.has(el)) return
      timers.set(
        el,
        window.setTimeout(() => {
          if (document.hidden || location.pathname !== activePath || !el.isConnected) return
          observer.unobserve(el)
          visible.delete(el)
          timers.delete(el)
          reports.get(el)?.()
        }, 2000),
      )
    }
    function visibility() {
      visible.forEach(schedule)
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target)
          else visible.delete(entry.target)
          schedule(entry.target)
        }
      },
      { rootMargin: '-40px 0px -40px 0px' },
    )
    if (path === '/') {
      for (const id of features) {
        // The OCR tab stays visible even when its content is hidden.
        const target = document.getElementById(id === 'ocr' ? 'ocr-panel' : id)
        if (target) reports.set(target, () => publicEvent('feature_view', { feature_name: id }))
      }
      document.querySelectorAll('#faq details > p').forEach((answer, index) => {
        reports.set(answer, () => publicEvent('faq_view', { faq_id: 'faq_' + (index + 1) }))
      })
    }
    const end = document.querySelector('.guide-reading .guide-prose:last-child > :last-child')
    if (end) reports.set(end, () => publicEvent('guide_read_complete'))
    for (const el of reports.keys()) observer.observe(el)
    document.addEventListener('visibilitychange', visibility)
    stop = () => {
      observer.disconnect()
      timers.forEach((timer) => clearTimeout(timer))
      document.removeEventListener('visibilitychange', visibility)
    }
  }
  nuxt.hook('app:mounted', observe)
  nuxt.hook('page:finish', observe)
})
