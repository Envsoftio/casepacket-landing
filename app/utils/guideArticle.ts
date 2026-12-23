import features from '../../content/features.json' with { type: 'json' }
import site from '../../content/site.json' with { type: 'json' }
import type { GuideInsert } from '~~/shared/guides'

const featurePaths = new Set(features.map(({ path }) => path))

// The published feed can include an example between two sections. Its offset
// refers to the original HTML, before resolving local-preview image URLs.
export function guideArticleParts(
  { html, banner }: { html: string; banner?: GuideInsert },
  mediaOrigin?: string,
) {
  function resolveLinks(part: string) {
    // Keep links to our feature pages on the current deployment, including previews.
    const local = part.replace(
      /(<a\b[^>]*?\shref=)(["'])(.*?)\2/gi,
      (tag, prefix, quote, href: string) => {
        if (!href.startsWith(site.defaultOrigin + '/')) return tag
        const target = href.slice(site.defaultOrigin.length)
        return featurePaths.has(target.split(/[?#]/, 1)[0]!) ? prefix + quote + target + quote : tag
      },
    )
    return mediaOrigin
      ? local.replace(/(<img\b[^>]*?\ssrc=")(\/guides-media\/)/gi, `$1${mediaOrigin}$2`)
      : local
  }

  if (
    !banner ||
    !Number.isInteger(banner.position) ||
    banner.position < 0 ||
    banner.position > html.length ||
    (!banner.inline && (banner.position === 0 || !/^<h2\b/i.test(html.slice(banner.position)))) ||
    !/^\/[a-z0-9-]+\/$/.test(banner.href)
  ) {
    return { before: resolveLinks(html) }
  }
  return {
    before: resolveLinks(html.slice(0, banner.position)),
    banner,
    after: resolveLinks(html.slice(banner.position)),
  }
}
