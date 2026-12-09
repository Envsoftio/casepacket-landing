import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { publicPages, resolveSiteConfig } from '../scripts/site-config.mjs'

const dist = new URL('../dist/', import.meta.url)

function checkOutline(html, route) {
  const markup = html.replace(
    /<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi,
    '',
  )
  const tags = markup.matchAll(/<(\/?)(section|h[1-6])(?=[\s>])(?:[^>"']|"[^"]*"|'[^']*')*>/gi)
  const sections = []
  const headings = []
  for (const [tag, closing, rawName] of tags) {
    const name = rawName.toLowerCase()
    if (name === 'section') {
      if (closing) {
        const section = sections.pop()
        assert.ok(section?.heading, `${route}: section without a heading: ${section?.tag}`)
      } else {
        sections.push({ tag, heading: undefined })
      }
    } else if (!closing) {
      const level = Number(name[1])
      headings.push(level)
      const section = sections.at(-1)
      if (section && section.heading === undefined) {
        const parent = sections.at(-2)
        assert.ok(
          !parent || parent.heading,
          `${route}: parent section needs a heading before child sections`,
        )
        const expected = parent ? parent.heading + 1 : headings.length === 1 ? 1 : 2
        assert.equal(level, expected, `${route}: expected H${expected} in ${section.tag}`)
        section.heading = level
      }
    }
  }
  assert.equal(sections.length, 0, `${route}: unclosed section`)
  assert.equal(headings.filter((level) => level === 1).length, 1, `${route}: expected one H1`)
  assert.equal(headings[0], 1, `${route}: the first heading must be H1`)
  for (let index = 1; index < headings.length; index++) {
    const [before, after] = headings.slice(index - 1, index + 1)
    assert.ok(after <= before + 1, `${route}: heading ${index + 1} skips H${before} to H${after}`)
  }
}

// npm test also runs from clean checkouts. postgenerate always supplies the export.
test(
  'every generated public route has a valid heading outline',
  {
    skip: existsSync(dist) ? false : 'Run npm run generate to create the public HTML.',
  },
  async (t) => {
    for (const { path } of publicPages(resolveSiteConfig({}))) {
      await t.test(path, async () => {
        const file = new URL(path.slice(1) + 'index.html', dist)
        checkOutline(await readFile(file, 'utf8'), path)
      })
    }
  },
)
