import themeInit from '~~/public/theme-init.js?raw'
import site from '~~/content/site.json'
import { NO_INDEX } from '~~/scripts/discovery.mjs'

export interface PageSeo {
  title: string
  description: string
  path: string
  markdownPath?: string
  breadcrumbName?: string
  parentBreadcrumb?: { name: string; path: string }
  canonical?: string
  robots?: string
  indexable?: boolean
  article?: {
    image?: string
    imageAlt?: string
    publishedAt?: string
    modifiedAt?: string
    openGraphTitle?: string
    openGraphDescription?: string
  }
}

/** Public documents derive canonical and social URLs from the configured origin. */
export function useSiteSeo(page: PageSeo, { marketing = false } = {}): void {
  const config = useAppConfig().publicSeo
  const canonical = new URL(page.canonical || page.path, config.siteUrl).href
  const image = new URL(page.article?.image || site.socialImage.path, config.siteUrl).href
  const indexable = config.indexable && page.indexable !== false

  const markdownAlternate =
    indexable && page.markdownPath
      ? [
          {
            key: 'markdown-alternate',
            rel: 'alternate' as const,
            type: 'text/markdown',
            href: new URL(page.markdownPath, config.siteUrl).href,
          },
        ]
      : []

  useSeoMeta({
    title: page.title,
    description: page.description,
    robots: indexable ? page.robots || 'index, follow, max-image-preview:large' : NO_INDEX,
    ogType: page.article ? 'article' : 'website',
    ogSiteName: site.name,
    ogLocale: site.language.replace('-', '_'),
    ogTitle: page.article?.openGraphTitle || page.title,
    ogDescription: page.article?.openGraphDescription || page.description,
    ogUrl: canonical,
    ogImage: image,
    ogImageType:
      !page.article?.image && site.socialImage.type === 'image/jpeg'
        ? site.socialImage.type
        : undefined,
    ogImageWidth: page.article?.image ? undefined : site.socialImage.width,
    ogImageHeight: page.article?.image ? undefined : site.socialImage.height,
    ogImageAlt: page.article?.image ? page.article.imageAlt : site.socialImage.alt,
    articlePublishedTime: page.article?.publishedAt,
    articleModifiedTime: page.article?.modifiedAt,
    twitterCard: 'summary_large_image',
    twitterTitle: page.title,
    twitterDescription: page.description,
    twitterImage: image,
    twitterImageAlt: page.article?.image ? page.article.imageAlt : site.socialImage.alt,
  })

  if (marketing) {
    useHead({
      bodyAttrs: { class: 'landing-page' },
      script: [{ key: 'casepacket-motion-init', src: '/motion-init.js', defer: true }],
      link: [
        {
          key: 'body-font',
          rel: 'preload',
          as: 'font',
          href: '/fonts/plus-jakarta-sans-latin-variable.woff2',
          type: 'font/woff2',
          crossorigin: '',
          media: '(min-width: 768px)',
        },
      ],
    })
  }

  useHead({
    script: [
      {
        key: 'casepacket-theme-init',
        src: false,
        textContent: `if (!document.documentElement.dataset.theme) {
${themeInit}
}`,
      },
    ],
    link: [{ key: 'canonical', rel: 'canonical', href: canonical }, ...markdownAlternate],
  })

  if (page.breadcrumbName) {
    const breadcrumbs = [
      { name: 'Home', path: '/' },
      ...(page.parentBreadcrumb ? [page.parentBreadcrumb] : []),
      { name: page.breadcrumbName, path: page.path },
    ]
    const breadcrumbSchema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      '@id': `${canonical}#breadcrumb`,
      itemListElement: breadcrumbs.map(({ name, path }, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name,
        item: new URL(path, config.siteUrl).href,
      })),
    }
    useHead({
      script: [
        {
          key: 'public-breadcrumb',
          type: 'application/ld+json',
          textContent: JSON.stringify(breadcrumbSchema).replace(/</g, '\\u003c'),
        },
      ],
    })
  }
}
