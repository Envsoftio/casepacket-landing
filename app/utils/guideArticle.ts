import type { GuideInsert } from '~~/shared/guides'

// The published feed can include an example between two sections. Its offset
// refers to the original HTML, before resolving local-preview image URLs.
export function guideArticleParts(
  { html, banner }: { html: string; banner?: GuideInsert },
  mediaOrigin?: string,
) {
  function resolveMedia(part: string) {
    return mediaOrigin
      ? part.replace(/(<img\b[^>]*?\ssrc=")(\/guides-media\/)/gi, `$1${mediaOrigin}$2`)
      : part
  }

  if (
    !banner ||
    !Number.isInteger(banner.position) ||
    banner.position < 0 ||
    banner.position > html.length ||
    (!banner.inline && (banner.position === 0 || !/^<h2\b/i.test(html.slice(banner.position)))) ||
    !/^\/[a-z0-9-]+\/$/.test(banner.href)
  ) {
    return { before: resolveMedia(html) }
  }
  return {
    before: resolveMedia(html.slice(0, banner.position)),
    banner,
    after: resolveMedia(html.slice(banner.position)),
  }
}
