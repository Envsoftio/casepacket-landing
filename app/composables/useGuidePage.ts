import { guideCacheHeaders, type GuideImage } from '~~/shared/guides'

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
