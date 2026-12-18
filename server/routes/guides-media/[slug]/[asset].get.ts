import { createError } from 'h3'
import { isGuideSlug } from '../../../../shared/guides'
import {
  getBlogConnection,
  guidesUnavailable,
  isBlogIdentifier,
  readGuideImage,
} from '../../../utils/seoblog'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  const slug = getRouterParam(event, 'slug')
  const asset = getRouterParam(event, 'asset')
  const filename = getRouterParam(event, 'filename')
  const { variant = '' } = getQuery(event)
  if (
    isGuideSlug(slug) &&
    asset &&
    isBlogIdentifier(asset) &&
    typeof variant === 'string' &&
    (!variant || isBlogIdentifier(variant))
  ) {
    try {
      const connection = getBlogConnection(event)
      const image = connection && (await readGuideImage(connection, slug, asset, variant, filename))
      if (image?.body) {
        setHeader(event, 'Cache-Control', 'public, max-age=300')
        setHeader(event, 'Netlify-Vary', 'query')
        setHeader(event, 'Netlify-CDN-Cache-Control', 'public, durable, max-age=3600')
        const contentType = image.headers.get('content-type')
        if (contentType) setHeader(event, 'Content-Type', contentType)
        setHeader(event, 'X-Content-Type-Options', 'nosniff')
        return sendStream(event, image.body)
      }
    } catch (error) {
      guidesUnavailable(error)
    }
  }
  throw createError({ statusCode: 404, statusMessage: 'Guide image not found' })
})
