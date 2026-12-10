import { applicationFailure } from './application-error.ts'
import { casePacketEnv } from '../../lib/casepacket-env.mjs'

const releaseApi = 'https://api.github.com/repos/Envsoftio/advocate_app'
const cdnHosts = new Set([
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
  'github-releases.githubusercontent.com',
])

export const stableReleaseTag = /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/
export const unsignedReleaseTag = /^v\d+\.\d+\.\d+-unsigned\.[1-9]\d*$/
const selfSignedReleaseMarker = '<!-- casepacket-release-channel:self-signed -->'

export type GithubAsset = { id: number; name: string; size: number }
export type GithubRelease = {
  tag_name: string
  draft: boolean
  prerelease: boolean
  body?: string | null
  assets: GithubAsset[]
}

export function isSelfSignedRelease(release: GithubRelease) {
  return (
    unsignedReleaseTag.test(release.tag_name) ||
    (stableReleaseTag.test(release.tag_name) &&
      typeof release.body === 'string' &&
      release.body.includes(selfSignedReleaseMarker))
  )
}

async function githubRequest(path: string, accept: string, timeout = 10_000) {
  const token = casePacketEnv('RELEASES_GITHUB_TOKEN')?.trim()
  if (!token) applicationFailure(503, 'release_token_missing')
  try {
    return await fetch(releaseApi + path, {
      headers: {
        Accept: accept,
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeout),
    })
  } catch {
    applicationFailure(503, 'github_unavailable')
  }
}

function githubResponseFailure(status: number, repositoryAccess = false): never {
  if (status === 401) applicationFailure(503, 'release_token_rejected')
  if (status === 403 || (status === 404 && repositoryAccess))
    applicationFailure(503, 'release_repo_inaccessible')
  if (status >= 500 || status === 408 || status === 429)
    applicationFailure(503, 'github_unavailable')
  applicationFailure(503, 'release_feed_invalid')
}

async function checkReleaseAccess() {
  const access = await githubRequest('/releases?per_page=1', 'application/vnd.github+json')
  if (!access.ok) githubResponseFailure(access.status, true)
  await access.body?.cancel().catch(() => applicationFailure(503, 'github_unavailable'))
}

export async function readGithubReleaseJson(path: string, allowMissing = false): Promise<unknown> {
  const accept = 'application/vnd.github+json'
  const response = await githubRequest(path, accept)
  if (allowMissing && response.status === 404) {
    // GitHub also returns 404 when a credential cannot access a private repository.
    await checkReleaseAccess()
    return null
  }
  if (!response.ok) githubResponseFailure(response.status, true)
  return parseGithubJson(response)
}

async function parseGithubJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch (error) {
    applicationFailure(
      503,
      error instanceof SyntaxError ? 'release_feed_invalid' : 'github_unavailable',
    )
  }
}

export function isPublishedRelease(value: unknown): value is GithubRelease {
  if (!value || typeof value !== 'object') return false
  const release = value as Partial<GithubRelease>
  return (
    release.draft === false &&
    typeof release.prerelease === 'boolean' &&
    typeof release.tag_name === 'string' &&
    Array.isArray(release.assets)
  )
}

export function findReleaseAsset(release: GithubRelease, name: string): GithubAsset | undefined {
  return release.assets.find(
    (asset) =>
      asset?.name === name &&
      Number.isSafeInteger(asset.id) &&
      asset.id > 0 &&
      Number.isSafeInteger(asset.size) &&
      asset.size > 0,
  )
}

export async function openReleaseAsset(
  asset: GithubAsset,
  timeout = asset.name === 'latest.json' ? 10_000 : 15 * 60_000,
) {
  const response = await githubRequest(
    `/releases/assets/${asset.id}`,
    'application/octet-stream',
    timeout,
  )
  if (
    response.status === 200 &&
    response.body &&
    (asset.name === 'latest.json' || !response.headers.get('content-type')?.includes('json'))
  )
    return { response }
  if (response.status === 404) await checkReleaseAccess()
  if (response.status !== 302) githubResponseFailure(response.status)
  let url: URL
  try {
    url = new URL(response.headers.get('location') || '')
  } catch {
    applicationFailure(503, 'release_feed_invalid')
  }
  if (
    url.protocol !== 'https:' ||
    !cdnHosts.has(url.hostname) ||
    url.port ||
    url.username ||
    url.password ||
    url.hash
  )
    applicationFailure(503, 'release_feed_invalid')
  return { location: url.href }
}

export async function readReleaseManifest(asset: GithubAsset): Promise<unknown> {
  if (asset.size > 256 * 1024) applicationFailure(503, 'release_feed_invalid')
  const opened = await openReleaseAsset(asset)
  if (opened.response) return parseGithubJson(opened.response)
  let response: Response
  try {
    response = await fetch(opened.location, {
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    applicationFailure(503, 'github_unavailable')
  }
  if (!response.ok)
    applicationFailure(503, response.status >= 500 ? 'github_unavailable' : 'release_feed_invalid')
  return parseGithubJson(response)
}
