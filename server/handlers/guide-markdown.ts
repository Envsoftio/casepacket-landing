import { createError, type H3Event } from 'h3'
import { isGuideSlug } from '../../shared/guides'
import { NO_INDEX } from '../../scripts/discovery.mjs'
import { guideMarkdown } from '../utils/guide-discovery'
import {
  findBlogRedirect,
  getBlogConnection,
  guidesUnavailable,
  publicGuide,
  readBlogPost,
} from '../utils/seoblog'

export async function renderGuideMarkdown(event: H3Event, slug: string) {
  setHeader(event, 'Cache-Control', 'no-store')
  if (isGuideSlug(slug)) {
    try {
      const connection = getBlogConnection(event)
      if (connection) {
        const post = await readBlogPost(connection, slug)
        if (post) {
          const { siteUrl, indexable } = useRuntimeConfig(event).public.casepacket
          const guide = publicGuide(post, connection.baseUrl, siteUrl)
          setHeader(event, 'Content-Type', 'text/markdown; charset=utf-8')
          setHeader(event, 'Link', '<' + guide.seo.canonical + '>; rel="canonical"')
          if (!indexable || !guide.seo.indexable) setHeader(event, 'X-Robots-Tag', NO_INDEX)
          return send(event, guideMarkdown(guide, siteUrl))
        }
        const redirect = await findBlogRedirect(connection, slug)
        if (redirect) {
          return sendRedirect(event, redirect.slice(0, -1) + '.md', 301)
        }
      }
    } catch (error) {
      guidesUnavailable(error)
    }
  }
  throw createError({ statusCode: 404, statusMessage: 'Guide not found' })
}
