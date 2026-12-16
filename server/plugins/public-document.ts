import { getRequestURL } from 'h3'
import { renderPublicDocument } from '../../scripts/document-policy.mjs'

export default defineNitroPlugin((app) => {
  if (import.meta.dev) return

  app.hooks.hook('render:response', (response, { event }) => {
    if ((response.statusCode && response.statusCode !== 200) || typeof response.body !== 'string')
      return

    const document = renderPublicDocument(
      response.body,
      getRequestURL(event).pathname,
      useRuntimeConfig(event),
    )
    if (!document) return
    response.body = document.html
    response.headers = { ...response.headers, 'Content-Security-Policy': document.policy }
  })
})
