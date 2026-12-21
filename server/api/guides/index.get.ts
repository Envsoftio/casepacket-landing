import { createError } from 'h3'
import { parseGuideQuery } from '../../../shared/guide-listings'
import { guideCacheHeaders, isGuideSlug, type GuideList } from '../../../shared/guides'
import {
  getBlogConnection,
  guidesUnavailable,
  isDiscoverableGuide,
  guideSummary,
  guideListing,
} from '../../utils/seoblog'

export default defineEventHandler(async (event): Promise<GuideList> => {
  setHeader(event, 'Cache-Control', 'no-store')
  const query = parseGuideQuery(getQuery(event))
  if (!query) throw createError({ statusCode: 400, statusMessage: 'Invalid guide request' })
  const { cursor, tag, category } = query
  try {
    const connection = getBlogConnection(event)
    if (!connection) return { guides: [], connected: false, indexable: false }
    const { posts, nextCursor, projectId } = await guideListing(connection, cursor, tag, category)
    const { siteUrl } = useRuntimeConfig(event).public.casepacket
    if (posts.length) setHeaders(event, guideCacheHeaders)
    return {
      guides: posts
        .filter(({ slug }) => isGuideSlug(slug))
        .map((post) => guideSummary(post, connection.baseUrl, projectId)),
      connected: true,
      indexable: posts.some((post) => isDiscoverableGuide(post, siteUrl)),
      nextCursor,
    }
  } catch (error) {
    guidesUnavailable(error)
  }
})
