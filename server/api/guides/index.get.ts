import { createError } from 'h3'
import { guideCacheHeaders, isGuideSlug, type GuideList } from '../../../shared/guides'
import {
  getBlogConnection,
  guidesUnavailable,
  guideSummary,
  guideListing,
} from '../../utils/seoblog'

export default defineEventHandler(async (event): Promise<GuideList> => {
  setHeader(event, 'Cache-Control', 'no-store')
  const { cursor, tag, category } = getQuery(event)
  if (
    (cursor !== undefined &&
      (typeof cursor !== 'string' || !/^[A-Za-z0-9_-]{1,512}$/.test(cursor))) ||
    (tag !== undefined && !isGuideSlug(tag)) ||
    (category !== undefined && !isGuideSlug(category))
  ) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid guide request' })
  }
  try {
    const connection = getBlogConnection(event)
    if (!connection) return { guides: [], connected: false }
    const { posts, nextCursor, projectId } = await guideListing(connection, cursor, tag, category)
    if (posts.length) setHeaders(event, guideCacheHeaders)
    return {
      guides: posts
        .filter(({ slug }) => isGuideSlug(slug))
        .map((post) => guideSummary(post, connection.baseUrl, projectId)),
      connected: true,
      nextCursor,
    }
  } catch (error) {
    guidesUnavailable(error)
  }
})
