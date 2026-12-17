import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { parse } from 'vue/compiler-sfc'

const root = fileURLToPath(new URL('../', import.meta.url))
// Only prose links and explicit hover or focus feedback add an underline.
const underlineRules = new Map([
  ['app/assets/css/guides.css', new Set(['.guide-prose a'])],
  [
    'app/assets/css/ui.css',
    new Set(['.ui-prose-link, .policy-prose a', '.ui-data-link:is(:hover, :focus-visible)']),
  ],
  [
    'app/assets/css/account-entry.css',
    new Set([
      '.account-entry :deep(.portal-link:hover)',
      '.account-entry-footer :deep(a:hover), .account-entry-footer :deep(a:focus-visible)',
    ]),
  ],
])

const underlineUtility = /(?:^|[\s'":!\x60])underline(?=$|[\s'"!\x60])/u
const underlineDeclaration = /\btext-decoration(?:-line)?\s*:[^;{}]*\bunderline\b/i

function checkCss(source, path, violations) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const [, selector, declarations] of css.matchAll(/([^{}]+)\{([^{}]*)/g)) {
    if (underlineDeclaration.test(declarations)) {
      const rule = selector.trim().replace(/\s+/g, ' ')
      if (!underlineRules.get(path)?.has(rule)) {
        violations.push(`${path}: ${rule}`)
      }
    }
  }
  for (const [apply] of css.matchAll(/@apply\b[^;]+/g)) {
    if (underlineUtility.test(apply)) violations.push(`${path}: ${apply.trim()}`)
  }
}

function checkTemplate(node, path, violations) {
  for (const attr of node.props ?? []) {
    const name = attr.arg?.content ?? attr.name
    const value = attr.exp?.loc.source ?? attr.value?.content ?? ''
    if (name === 'class' && underlineUtility.test(value)) {
      violations.push(`${path}:${attr.loc.start.line}: ${value}`)
    }
    if (name === 'style' && /text-?decoration(?:-?line)?['"]?\s*:[^;]*\bunderline\b/i.test(value)) {
      violations.push(`${path}:${attr.loc.start.line}: ${value}`)
    }
  }
  for (const child of node.children ?? []) checkTemplate(child, path, violations)
}

test('underlines are limited to approved prose and interaction rules', async () => {
  const violations = []
  for (const directory of ['app', 'public']) {
    const files = await readdir(join(root, directory), { recursive: true, withFileTypes: true })
    for (const file of files) {
      if (!file.isFile() || !/\.(?:vue|css|html)$/.test(file.name)) continue
      const absolute = join(file.parentPath, file.name)
      const path = relative(root, absolute).split(sep).join('/')
      const source = await readFile(absolute, 'utf8')
      if (path.endsWith('.vue')) {
        const { descriptor } = parse(source, { filename: path })
        if (descriptor.template?.ast) checkTemplate(descriptor.template.ast, path, violations)
        for (const style of descriptor.styles) checkCss(style.content, path, violations)
      } else if (path.endsWith('.css')) {
        checkCss(source, path, violations)
      } else {
        for (const [, style] of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
          checkCss(style, path, violations)
        }
      }
    }
  }
  assert.deepEqual(violations, [], violations.join('\n'))
})
