import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getEarlyAccessDestination } from '../lib/early-access-sheets.mjs'
import { casePacketEnv } from '../lib/casepacket-env.mjs'

export const PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url))

const defaultFacts = JSON.parse(readFileSync(join(PROJECT_ROOT, 'content/site.json'), 'utf8'))

// Canonicals, metadata and generated discovery files share this validated origin.
export function validateSiteOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('CASEPACKET_SITE_URL must be an absolute HTTPS origin.')
  }
  const input = value.trim()
  let url
  try {
    url = new URL(input)
  } catch {
    throw new Error('CASEPACKET_SITE_URL must be an absolute HTTPS origin.')
  }
  if (
    !/^https:\/\/[^/?#\\\s]+\/?$/i.test(input) ||
    url.protocol !== 'https:' ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    throw new Error(
      'CASEPACKET_SITE_URL must be an HTTPS origin without a path, query, fragment or credentials.',
    )
  }
  return url.origin
}

function booleanValue(value, fallback, name) {
  if (value === undefined || value === null || value === '') return fallback
  const text = String(value).trim().toLowerCase()
  if (text === 'true' || text === '1') return true
  if (text === 'false' || text === '0') return false
  throw new Error(name + ' must be true or false.')
}

function indexingSetting(env, fallback) {
  const direct = booleanValue(env.INDEXABLE, fallback, 'INDEXABLE')
  const publicValue = booleanValue(env.NUXT_PUBLIC_INDEXABLE, fallback, 'NUXT_PUBLIC_INDEXABLE')
  const hasDirect = env.INDEXABLE !== undefined && env.INDEXABLE !== ''
  const hasPublic = env.NUXT_PUBLIC_INDEXABLE !== undefined && env.NUXT_PUBLIC_INDEXABLE !== ''
  if (hasDirect && hasPublic && direct !== publicValue) {
    throw new Error('INDEXABLE and NUXT_PUBLIC_INDEXABLE must agree.')
  }
  return hasDirect ? direct : publicValue
}

function supportMailbox(value) {
  const email = value?.trim() || 'hello@casepacket.legal'
  const [recipient, domain] = email.split('@')
  if (
    email.length > 254 ||
    recipient.length > 64 ||
    !/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@[a-z0-9.-]+$/i.test(email) ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(
      domain,
    )
  ) {
    throw new Error('CASEPACKET_SUPPORT_EMAIL must be a single email address.')
  }
  return email
}

const defaultFeatures = JSON.parse(
  readFileSync(join(PROJECT_ROOT, 'content/features.json'), 'utf8'),
)

export function publicPages({ facts, features }) {
  return [facts.homepage, ...facts.legalDocuments, ...features]
}

export function publicRedirects(settings) {
  return Object.fromEntries([
    ['/llm.txt', '/llms.txt'],
    ...publicPages(settings).flatMap(({ path }) => [
      [path + 'index.html', path],
      ...(path === '/' ? [] : [[path.slice(0, -1), path]]),
    ]),
  ])
}

export function resolveSiteConfig(
  env = process.env,
  facts = defaultFacts,
  features = defaultFeatures,
) {
  const isPreview = ['deploy-preview', 'branch-deploy', 'staging'].includes(env.CONTEXT)
  const requestedIndexing = indexingSetting(env, !isPreview)
  return {
    siteUrl: validateSiteOrigin(
      isPreview || env.CONTEXT === 'production'
        ? facts.defaultOrigin
        : casePacketEnv('SITE_URL', env) || facts.defaultOrigin,
    ),
    indexable: !isPreview && requestedIndexing,
    googleTagManagerId:
      env.CONTEXT === 'production' && !casePacketEnv('LOCAL_TRIAL_BUILD_DIR', env)
        ? facts.googleTagManagerId
        : '',
    earlyAccessEnabled: Boolean(getEarlyAccessDestination(env)),
    supportEmail: supportMailbox(env.CASEPACKET_SUPPORT_EMAIL),
    facts,
    features,
  }
}

// Explicit env objects keep tests isolated. Normal CLI/Nuxt use also reads .env.
export function loadSiteConfig({ projectRoot = PROJECT_ROOT, env = process.env } = {}) {
  const envFile = join(projectRoot, '.env')
  if (env === process.env && existsSync(envFile)) process.loadEnvFile(envFile)
  const facts = JSON.parse(readFileSync(join(projectRoot, 'content/site.json'), 'utf8'))
  return resolveSiteConfig(env, facts)
}

export function canonicalUrl(path, siteUrl) {
  if (
    typeof path !== 'string' ||
    !path.startsWith('/') ||
    path.startsWith('//') ||
    /[\\?#\s]/.test(path)
  ) {
    throw new Error('Canonical paths must be rooted paths without a query, fragment or whitespace.')
  }
  return new URL(path, validateSiteOrigin(siteUrl)).href
}
