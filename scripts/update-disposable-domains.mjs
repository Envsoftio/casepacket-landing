import { readFile, writeFile } from 'node:fs/promises'

const project = 'disposable-email-domains/disposable-email-domains'
const directory = new URL('../server/assets/email-domains/', import.meta.url)
const listFile = new URL('disposable-email-domains.txt', directory)
const api = 'https://api.github.com/repos/' + project + '/commits/main'
async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error(`Upstream returned HTTP ${response.status}`)
  return response.text()
}
const { sha, commit } = JSON.parse(await download(api))
if (!/^[a-f\d]{40}$/.test(sha)) throw new Error('Missing upstream commit ID')
const raw = `https://raw.githubusercontent.com/${project}/${sha}/`
const licence = await download(raw + 'LICENSE.txt')
if (!licence.startsWith('CC0 1.0 Universal (CC0 1.0)')) {
  throw new Error('The upstream licence changed. Review it before updating the list.')
}
const parse = (text) =>
  new Set(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#')),
  )
const old = parse(await readFile(listFile, 'utf8'))
const next = parse(await download(raw + 'disposable_email_blocklist.conf'))
if (next.size < 1000 || [...next].some((domain) => !/^[a-z\d.-]+\.[a-z\d-]+$/.test(domain))) {
  throw new Error('The upstream blocklist format changed.')
}

await writeFile(new URL('LICENSE.txt', directory), licence.replace(/[ \t]+$/gm, ''))
await writeFile(
  listFile,
  [
    `# Source: https://github.com/${project}/commit/${sha}`,
    `# Date: ${commit.committer.date}`,
    '# Licence: CC0-1.0',
    ...next,
    '',
  ].join('\n'),
)
console.log(
  `${[...next].filter((domain) => !old.has(domain)).length} domains added, ${[...old].filter((domain) => !next.has(domain)).length} removed`,
)
