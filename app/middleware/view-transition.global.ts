// Dashboard pages can fetch inside Suspense. Keep their shell interactive while data loads.
export default defineNuxtRouteMiddleware((to, from) => {
  const isDashboard = (path: string) => /^\/(?:a|internal|portal)(?:\/|$)/.test(path)
  if (isDashboard(to.path) || isDashboard(from.path)) to.meta.viewTransition = false
})
