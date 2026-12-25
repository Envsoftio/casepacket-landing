import type { Client } from '@libsql/client'
import { createClient as createWebClient } from '@libsql/client/web'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { drizzle } from 'drizzle-orm/libsql/web'
import * as authSchema from './auth-schema.ts'

const url =
  process.env.TURSO_DATABASE_URL ||
  (process.env.NODE_ENV === 'production' ? '' : 'file:.data/casepacket-dev.db')
if (!url) throw new Error('TURSO_DATABASE_URL is required in production')
if (url.startsWith('libsql://') && !process.env.TURSO_AUTH_TOKEN) {
  throw new Error('TURSO_AUTH_TOKEN is required for the hosted database')
}

// A clean checkout has no .data directory when Nuxt first prerenders.
if (!process.env.TURSO_DATABASE_URL) mkdirSync(resolve('.data'), { recursive: true })

// Resolve the local driver from the project on disk. Nitro can supply a virtual
// import.meta.url during prerendering, which Windows cannot use with createRequire.
const createClient = url.startsWith('file:')
  ? (
      createRequire(resolve('package.json'))(
        '@libsql/client/sqlite3',
      ) as typeof import('@libsql/client/sqlite3')
    ).createClient
  : createWebClient
export const client: Client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN })
export const db = drizzle(client, { schema: authSchema })
