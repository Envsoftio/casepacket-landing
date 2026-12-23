import site from '~~/content/site.json'
import { guideCacheHeaders, type GuideImage, type GuideSummary } from '~~/shared/guides'

// Only an unconfigured local development server reads the published feed.
// Share the public origin with hydration, never the CMS connection settings.
export function useGuideOrigin() {
  if (!import.meta.dev) return
  return (
    useState('guide-origin', () => {
      if (
        import.meta.server &&
        ['localhost', '127.0.0.1', '[::1]'].includes(useRequestURL().hostname)
      ) {
        const config = useRuntimeConfig()
        if (!config.seoBlogApiBaseUrl.trim() && !config.seoBlogApiKey.trim())
          return site.defaultOrigin
      }
      return ''
    }).value || undefined
  )
}

export function resolveGuideImage<T extends GuideSummary>(guide: T, origin?: string): T {
  if (!origin || !guide.image?.url.startsWith('/guides-media/')) return guide
  return { ...guide, image: { ...guide.image, url: origin + guide.image.url } }
}

const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })
export function formatGuideDate(value: string) {
  return Number.isFinite(Date.parse(value)) ? date.format(new Date(value)) : value
}

export function useGuidePage(cacheable: boolean, image?: GuideImage) {
  if (import.meta.server) {
    if (cacheable) {
      for (const [name, value] of Object.entries(guideCacheHeaders))
        useResponseHeader(name).value = value
    } else useResponseHeader('Cache-Control').value = 'no-store'
  }
  if (image)
    useHead({ link: [{ rel: 'preload', as: 'image', href: image.url, fetchpriority: 'high' }] })
}
