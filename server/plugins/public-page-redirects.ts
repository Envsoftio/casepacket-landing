import { renderGuideMarkdown } from '../handlers/guide-markdown'

export default defineNitroPlugin((nitro) => {
  const redirects = new Map(Object.entries(useRuntimeConfig().publicPageRedirects))
  nitro.hooks.hook('request', async (event) => {
    if (event.method !== 'GET' && event.method !== 'HEAD') return
    const { pathname, search } = getRequestURL(event)
    const canonicalPath =
      redirects.get(pathname) || (pathname === '/guides' ? '/guides/' : undefined)
    if (canonicalPath) await sendRedirect(event, canonicalPath + search, 301)
    const markdownSlug = /^\/guides\/([^/]+)\.md$/.exec(pathname)?.[1]
    if (markdownSlug) await renderGuideMarkdown(event, markdownSlug)
  })
})
