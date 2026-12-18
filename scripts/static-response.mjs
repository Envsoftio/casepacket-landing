/**
 * Choose an available representation using RFC 9110 section 12.5.3.
 * An implicit identity representation is a fallback; an explicit identity
 * quality participates in the preference order. Ties prefer br, then gzip.
 *
 * @param {string | string[] | undefined} header
 * @param {{ br?: boolean, gzip?: boolean }} available
 * @returns {'br' | 'gzip' | 'identity' | null}
 */
export function negotiateEncoding(header, available = {}) {
  const value = Array.isArray(header) ? header.join(',') : header
  // No header permits any representation; use the uncompressed original.
  // An empty header explicitly asks for no content coding.
  if (!value?.trim()) return 'identity'

  const qualities = new Map()
  for (const item of value.split(',')) {
    const [rawCoding, ...parameters] = item.trim().split(';')
    const coding = rawCoding?.trim().toLowerCase()
    if (!coding || !/^[!#$%&'*+.^_`|~0-9a-z-]+$/.test(coding)) continue

    let quality = 1
    if (parameters.length) {
      const weight =
        parameters.length === 1
          ? parameters[0].match(/^\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)\s*$/i)
          : null
      // Invalid weights must never turn a refused coding into an accepted one.
      quality = weight ? Number(weight[1]) : 0
    }
    // Conflicting duplicate entries are handled conservatively (q=0 wins).
    qualities.set(coding, Math.min(qualities.get(coding) ?? 1, quality))
  }

  let selected = null
  let selectedQuality = 0
  for (const coding of ['br', 'gzip']) {
    const quality = qualities.get(coding) ?? qualities.get('*') ?? 0
    if (available[coding] && quality > selectedQuality) {
      selected = coding
      selectedQuality = quality
    }
  }

  const identityQuality = qualities.get('identity')
  if (identityQuality !== undefined && identityQuality > selectedQuality) return 'identity'
  if (selected) return selected
  if (identityQuality !== undefined) return identityQuality > 0 ? 'identity' : null
  return qualities.get('*') === 0 ? null : 'identity'
}

/**
 * Parse the single byte ranges sent by native video controls. Ignore unsupported
 * forms (including multipart requests), and return null for an unsatisfiable range.
 * @param {string | undefined} header
 * @param {number} size
 */
export function videoByteRange(header, size) {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/i)
  if (!match || (!match[1] && !match[2])) return

  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  return start <= end ? { start, end } : null
}

/** Share the same seek responses between Nitro and the streaming static preview.
 * @param {number} size
 * @param {string | undefined} rangeHeader
 */
export function videoResponse(size, rangeHeader) {
  const range = videoByteRange(rangeHeader, size)
  const headers = { 'Accept-Ranges': 'bytes', 'Content-Length': size }
  if (range === null) {
    return {
      status: 416,
      headers: { ...headers, 'Content-Length': 0, 'Content-Range': `bytes */${size}` },
      range,
    }
  }
  if (!range) return { status: 200, headers, range }
  return {
    status: 206,
    headers: {
      ...headers,
      'Content-Length': range.end - range.start + 1,
      'Content-Range': `bytes ${range.start}-${range.end}/${size}`,
    },
    range,
  }
}

/** @param {string} pathname @param {number} status */
export function cacheControlForStaticResponse(pathname, status) {
  if (status !== 200 || pathname === '/_nuxt/builds/latest.json') return 'no-cache'
  if (pathname.startsWith('/_nuxt/')) return 'public, max-age=31536000, immutable'
  if (pathname.startsWith('/fonts/')) return 'public, max-age=86400'
  if (pathname.startsWith('/brand/') || pathname.startsWith('/og/')) return 'public, max-age=86400'
  return 'no-cache'
}
