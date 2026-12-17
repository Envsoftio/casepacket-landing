import { createError } from 'h3'
import { isGuideSlug, type GuideList } from '../../../shared/guides'
import {
  getBlogConnection,
  guidesUnavailable,
  guideSummary,
  listBlogPosts,
} from '../../utils/seoblog'

export default defineEventHandler(async (event): Promise<GuideList> => {
  setHeader(event, 'Cache-Control', 'no-store')
  const { cursor, tag } = getQuery(event)
  if (
    (cursor !== undefined &&
      (typeof cursor !== 'string' || !/^[A-Za-z0-9_-]{1,512}$/.test(cursor))) ||
    (tag !== undefined && !isGuideSlug(tag))
  ) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid guide request' })
  }
  try {
    const connection = getBlogConnection(event)
    if (!connection) return { guides: [], connected: false }
    const { posts, nextCursor } = await listBlogPosts(connection, { limit: 12, cursor, tag })
    return {
      guides: posts.filter(({ slug }) => isGuideSlug(slug)).map(guideSummary),
      connected: true,
      nextCursor,
    }
  } catch (error) {
    guidesUnavailable(error)
  }
})
