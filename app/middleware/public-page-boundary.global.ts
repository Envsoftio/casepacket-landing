export default defineNuxtRouteMiddleware((to, from) => {
  if (import.meta.server || useNuxtApp().isHydrating) return

  const { publicPagePaths } = useAppConfig()
  const isPublic = (path: string) => publicPagePaths.includes(path.replace(/\/?$/, '/'))
  // A document loaded with analytics must never inherit a private route or referrer.
  if (isPublic(to.path) !== isPublic(from.path)) {
    return navigateTo(to.fullPath, { external: true })
  }
})
