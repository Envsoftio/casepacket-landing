import { decodeHTML } from 'entities'

// Export only the reader-visible items in a published checklist or reference table.
// A plain text file works offline and carries the canonical link back to the full guidance.
function plain(html: string) {
  return decodeHTML(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

export function guideDownload(html: string, title: string, canonical: string) {
  const sections = html.split(/<h2\b[^>]*>/i).slice(1)
  for (const section of sections) {
    const heading = plain(section.split(/<\/h2>/i)[0] || '')
    if (!/\bchecklist\b/i.test(heading)) continue
    const list = section.match(/<(ul|ol)\b[^>]*>([\s\S]*?)<\/\1>/i)?.[2]
    if (!list) continue
    const items = Array.from(list.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi), (m) =>
      plain(m[1]!),
    ).filter(Boolean)
    if (items.length >= 2) {
      return {
        kind: 'checklist',
        text: [title, canonical, '', heading, ...items.map((item) => '[ ] ' + item)].join('\n'),
      }
    }
  }
  const table = html.match(/<table\b[^>]*>([\s\S]*?)<\/table>/i)?.[1]
  if (!table) return
  const rows = Array.from(table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi), (row) =>
    Array.from(row[1]!.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi), (cell) => plain(cell[1]!)),
  )
  const [labels, ...values] = rows
  if (
    !labels?.length ||
    !/<th\b/i.test(table) ||
    !values.length ||
    values.some((row) => row.length !== labels.length)
  )
    return
  const entries = values.map((row) =>
    row.map((value, index) => labels[index] + ' – ' + value).join('\n'),
  )
  return { kind: 'reference', text: [title + '\n' + canonical, ...entries].join('\n\n') }
}
