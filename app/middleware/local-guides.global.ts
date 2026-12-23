import { isGuideDocument } from '~~/shared/public-document-path.mjs'

export default defineNuxtRouteMiddleware((to, from) => {
  if (!import.meta.dev) return
  // Initialise on the first document, including visits that start on the homepage.
  // The public feed does not allow cross-origin browser requests. Let Nuxt SSR
  // fetch it when changing guides or filters, keeping section links in-page.
  const origin = useGuideOrigin()
  if (
    import.meta.client &&
    origin &&
    !useNuxtApp().isHydrating &&
    isGuideDocument(to.path) &&
    to.fullPath.split('#')[0] !== from.fullPath.split('#')[0]
  ) {
    return navigateTo(to.fullPath, { external: true })
  }
})
