import { createError } from 'h3'
import { isGuideSlug, type GuideResult } from '../../../shared/guides'
import {
  findBlogRedirect,
  getBlogConnection,
  guidesUnavailable,
  publicGuide,
  listBlogPosts,
  readBlogPost,
} from '../../utils/seoblog'

export default defineEventHandler(async (event): Promise<GuideResult> => {
  setHeader(event, 'Cache-Control', 'no-store')
  const slug = getRouterParam(event, 'slug')
  if (isGuideSlug(slug)) {
    try {
      const connection = getBlogConnection(event)
      if (connection) {
        const [post, catalog] = await Promise.all([
          readBlogPost(connection, slug),
          // A slow or unavailable list should not prevent delivery of the article.
          listBlogPosts(connection, { limit: 50, timeout: 1200 }).catch(() => undefined),
        ])
        if (post) {
          const origin = useRuntimeConfig(event).public.casepacket.siteUrl
          return { guide: publicGuide(post, connection.baseUrl, origin, catalog) }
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
