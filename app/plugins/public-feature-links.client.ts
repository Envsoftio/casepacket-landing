export default defineNuxtPlugin((nuxt) => {
  const router = useRouter()
  const { publicPagePaths } = useAppConfig()

  // Section heading links must work even while their interactive demos wait to hydrate.
  nuxt.hook('app:mounted', () => {
    document.addEventListener('click', (event) => {
      if (
        event.defaultPrevented ||
        event.button ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return
      if (!(event.target instanceof Element)) return
      const link = event.target.closest<HTMLAnchorElement>('a[data-public-feature-link]')
      if (!link || link.origin !== location.origin || !publicPagePaths.includes(link.pathname))
        return

      event.preventDefault()
      void router.push(link.pathname + link.search + link.hash)
    })
  })
})
