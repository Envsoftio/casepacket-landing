import { decodeHTML } from 'entities'
import features from '../../content/features.json' with { type: 'json' }
import saved from '../../content/guide-banners.json' with { type: 'json' }
import type { GuideInsert } from '../../shared/guides.ts'

const paths = new Set(features.map((f) => f.path))
const text = (s: string) => decodeHTML(s).replace(/\s+/g, ' ').trim()
const plain = (s: unknown): s is string => typeof s === 'string' && !!s.trim() && s.length <= 500
function valid(item: GuideInsert) {
  return (
    [item.title, item.body, item.link].every(plain) &&
    paths.has(item.href) &&
    Array.isArray(item.papers) &&
    [0, 3].includes(item.papers.length) &&
    item.papers.every(plain)
  )
}

// The portal sends sanitized, paired tags. Retain byte-for-byte slices and
// reject ambiguous boundaries instead of repairing or serializing its HTML.
function boundaries(html: string) {
  const stack: string[] = []
  const blocks: { name: string; start: number; end: number; open: string; nested: boolean }[] = []
  const tags = /<!--[\s\S]*?-->|<(\/?)([\w:-]+)(?:[^<>"']|"[^"]*"|'[^']*')*>/g
  let last = 0
  let start = 0
  let open = ''
  for (const m of html.matchAll(tags)) {
    if (html.slice(last, m.index).includes('<')) return
    last = m.index + m[0].length
    if (!m[2]) continue
    const name = m[2].toLowerCase()
    if (m[1]) {
      if (stack.pop() !== name) return
      if (!stack.length) blocks.push({ name, start, end: last, open, nested: false })
    } else if (!/^(?:br|hr|img|wbr|source|col|input|track|area|embed|meta|link)$/.test(name)) {
      if (!stack.length) {
        start = m.index
        open = m[0]
      } else if (name === 'h2' || name === 'aside')
        blocks.push({ name, start: m.index, end: last, open: m[0], nested: true })
      stack.push(name)
    }
  }
  if (!stack.length && !html.slice(last).includes('<')) return blocks
}

function fromArticle(raw: string, position: number) {
  const match =
    /^<aside\b[^>]*>\s*<p>\s*<strong>([^<]+)<\/strong>\s*<\/p>\s*<p>([^<]+)<\/p>\s*(?:<ul>([\s\S]*?)<\/ul>\s*)?<p>\s*<a\b([^>]*)>([^<]+)<\/a>\s*<\/p>\s*<\/aside>$/i.exec(
      raw,
    )
  if (!match) return
  const href = /\shref=(["'])(.*?)\1/i.exec(match[4]!)?.[2]
  if (!href) return
  const papers: string[] = []
  if (match[3] !== undefined) {
    const rest = match[3].replace(/<li>\s*(?:<p>([^<]+)<\/p>|([^<]+))\s*<\/li>/gi, (_, a, b) => {
      papers.push(text(a || b))
      return ''
    })
    if (rest.trim() || papers.length !== 3) return
  }
  const item = {
    title: text(match[1]!),
    body: text(match[2]!),
    papers,
    href: text(href),
    link: text(match[5]!),
    position,
    inline: true,
  }
  if (valid(item)) return item
}

export function separateTrial(
  html: string,
  slug: string,
  entries: Record<string, unknown> = saved,
): { html: string; banner?: GuideInsert } {
  const row = entries?.[slug] as
    (Partial<GuideInsert> & { before?: string; does?: string; reader?: string }) | undefined
  if (!row && !html.includes('data-editorial-block')) return { html }
  const blocks = boundaries(html)
  if (!blocks) return { html }
  for (const b of blocks) {
    if (b.name !== 'aside' || !/\sdata-editorial-block=(["'])cta\1/i.test(b.open)) continue
    if (b.nested) return { html }
    const banner = fromArticle(html.slice(b.start, b.end), b.start)
    if (banner) return { html: html.slice(0, b.start) + html.slice(b.end), banner }
  }
  if (
    !row ||
    !plain(row.before) ||
    !/^[\w-]{1,128}$/.test(row.before) ||
    !plain(row.does) ||
    !plain(row.reader)
  )
    return { html }
  const headings = blocks.filter((b) => b.name === 'h2')
  let target = headings.find((b) => /\sid=(["'])(.*?)\1/i.exec(b.open)?.[2] === row.before)
  if (!target) {
    const words = (s: string) => text(s.replace(/<[^>]+>/g, ' ')).split(/\s+/).length
    const goal = words(html) * 0.45
    let closest = Infinity
    for (const b of headings.slice(1)) {
      if (b.nested || /casepacket|questions|faq/i.test(html.slice(b.start, b.end))) continue
      const distance = Math.abs(words(html.slice(0, b.start)) - goal)
      if (distance < closest) {
        target = b
        closest = distance
      }
    }
  }
  if (!target || target.nested) return { html }
  const item = {
    title: row.title!,
    body: row.does + ' ' + row.reader,
    papers: row.papers!,
    href: row.href!,
    link: row.link!,
    position: target.start,
  }
  return valid(item) ? { html, banner: item } : { html }
}
