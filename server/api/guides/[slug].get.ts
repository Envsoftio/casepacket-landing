import { createError } from 'h3'
import { guideCacheHeaders, isGuideSlug, type GuideResult } from '../../../shared/guides'
import {
  findBlogRedirect,
  getBlogConnection,
  guidesUnavailable,
  publicGuide,
  guideWithSuggestions,
} from '../../utils/seoblog'

export default defineEventHandler(async (event): Promise<GuideResult> => {
  setHeader(event, 'Cache-Control', 'no-store')
  const slug = getRouterParam(event, 'slug')
  if (isGuideSlug(slug)) {
    try {
      const connection = getBlogConnection(event)
      if (connection) {
        const result = await guideWithSuggestions(connection, slug)
        if (result) {
          const origin = useRuntimeConfig(event).public.casepacket.siteUrl
          const guide = publicGuide(result.publication, connection.baseUrl, origin, result.related)
          setHeaders(event, guideCacheHeaders)
          return { guide }
        }
        const redirect = await findBlogRedirect(connection, slug)
        if (redirect) return { redirect }
      }
    } catch (error) {
      guidesUnavailable(error)
    }
  }
  throw createError({ statusCode: 404, statusMessage: 'Guide not found' })
})
