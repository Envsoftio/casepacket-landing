import { spawn } from 'node:child_process'
import { createPublicKey, generateKeyPairSync, randomBytes } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { generateContent } from './generate-content.mjs'

const project = fileURLToPath(new URL('../', import.meta.url))
const port = 31944
export const origin = `http://localhost:${port}`
export const devDatabase = join(process.env.TEMP, 'CP-Public-19643', 'trial', 'portal.db')
export const devDatabaseUrl = pathToFileURL(devDatabase).href.replace(
  /^file:\/\/\/(?=[A-Za-z]:\/)/,
  'file:',
)

function portInUse() {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: 'localhost', port })
    socket.setTimeout(2000, () => socket.destroy(new Error(`Timed out checking port ${port}.`)))
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', (error) => {
      if (error.code === 'ECONNREFUSED') resolve(false)
      else reject(error)
    })
  })
}

function localSecret(path, generate) {
  if (!existsSync(path)) writeFileSync(path, generate(), { flag: 'wx', mode: 0o600 })
  return readFileSync(path, 'utf8')
}

async function prepareDatabase(databaseUrl) {
  const client = createClient({ url: databaseUrl })
  try {
    await migrate(drizzle(client), { migrationsFolder: join(project, 'drizzle') })
    await client.execute({
      sql: "UPDATE oauth_client SET redirect_uris=? WHERE id='casepacket-desktop' AND client_id=id",
      args: [
        JSON.stringify([
          'legal.casepacket.studio:/oauth/callback',
          'http://127.0.0.1:3018/oauth/callback',
        ]),
      ],
    })
    if (process.platform === 'win32') {
      // Seed only the isolated trial database. An explicit admin pause takes precedence.
      const actor = 'local-trial-search-fixture'
      const lite = '1b04acba824817554f4ce23639bc8495ff70453b8fcb047900c731521021f2c1'
      const search = '0a34067a40f25d3149b36885faa62bee0e5284d0f9edc102acfc00e115d953e8'
      await client.batch(
        [
          {
            sql: 'INSERT INTO user (id, name, email) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING',
            args: [actor, 'Local trial model fixture', 'local-trial-model@example.test'],
          },
          {
            sql:
              'INSERT INTO ai_model (id, name, mode, revision, downloads_enabled, downloads_updated_at, downloads_updated_by_user_id) ' +
              "SELECT variant.model_id, '', '', 0, 1, ?, ? FROM ai_catalog_variant AS variant " +
              'JOIN ai_model AS release ON release.sha256 = variant.sha256 ' +
              "WHERE variant.sha256 IN (?, ?) AND variant.platform = 'macos-arm64' " +
              "AND variant.legacy = 1 AND variant.channel = 'stable' AND variant.state = 'published' " +
              'AND release.revoked = 0 ' +
              'ON CONFLICT(id) DO UPDATE SET downloads_enabled = excluded.downloads_enabled, ' +
              'downloads_updated_at = excluded.downloads_updated_at, downloads_updated_by_user_id = excluded.downloads_updated_by_user_id ' +
              'WHERE ai_model.downloads_enabled IS NULL',
            args: [Date.now(), actor, lite, search],
          },
        ],
        'write',
      )
    }
  } finally {
    client.close()
  }
}

export async function prepareDevPortal() {
  const nuxt = join(project, 'node_modules/nuxt/bin/nuxt.mjs')
  if (!existsSync(nuxt)) throw new Error(`Run npm ci in the portal checkout at ${project} first.`)
  if (await portInUse()) {
    throw new Error(
      `Port ${port} is already in use. Stop the running portal before starting another.`,
    )
  }

  const trial = join(process.env.TEMP, 'CP-Public-19643', 'trial')
  mkdirSync(trial, { recursive: true, mode: 0o700 })
  const signingKey = localSecret(join(trial, 'signing.pem'), () =>
    generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }),
  )
  const authSecret = localSecret(join(trial, 'auth-secret'), () =>
    randomBytes(32).toString('hex'),
  ).trimEnd()
  const dotenv = join(trial, 'empty.env')
  closeSync(openSync(dotenv, 'a', 0o600))
  if (readFileSync(dotenv).length)
    throw new Error(`The dev portal requires an empty file at ${dotenv}.`)
  const keyId = 'local-trial'
  const publicKey = createPublicKey(signingKey).export({ format: 'der', type: 'spki' })
  const verificationKeys = `${keyId}:${publicKey.subarray(-32).toString('base64url')}`

  await generateContent({ env: { ...process.env } })
  const vaultRecoverySecret = localSecret(join(trial, 'vault-recovery-secret'), () =>
    randomBytes(32).toString('hex'),
  )
  await prepareDatabase(devDatabaseUrl)
  console.log(`CasePacket dev database: ${devDatabase}`)
  return {
    verificationKeys,
    args: [
      nuxt,
      'dev',
      '--no-fork',
      '--no-tui',
      '--no-takeover',
      '--strictPort',
      '--host',
      'localhost',
      '--port',
      String(port),
      '--dotenv',
      dotenv,
    ],
    options: {
      cwd: project,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        TURSO_DATABASE_URL: devDatabaseUrl,
        TURSO_AUTH_TOKEN: '',
        CASEPACKET_LOCAL_TRIAL_BUILD_DIR: join(trial, '.nuxt'),
        CASEPACKET_LOCAL_TRIAL_BROWSER_CALLBACK: '1',
        BETTER_AUTH_URL: origin,
        BETTER_AUTH_SECRET: authSecret,
        CASEPACKET_DESKTOP_VAULT_RECOVERY_ENCRYPTION_KEY: vaultRecoverySecret,
        CASEPACKET_TRIAL_PER_INBOX: 'false',
        ZEPTOMAIL_SMTP_PASSWORD: '',
        ZEPTOMAIL_FROM: '',
        CASEPACKET_LICENCE_TRIALS_ENABLED: 'true',
        CASEPACKET_DESKTOP_LICENCE_SIGNING_KEY_ID: keyId,
        CASEPACKET_DESKTOP_LICENCE_SIGNING_KEY: signingKey,
      },
    },
  }
}

// Nuxt can accept connections before Nitro has a worker to handle the request.
// Warm up SSR before handing the browser a link to the staff portal.
async function waitForPortal(server) {
  const deadline = Date.now() + 120_000
  let status = 'no response'
  while (server.exitCode === null && server.signalCode === null && !server.killed) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) {
      server.kill()
      throw new Error(
        'Local portal startup timed out on /sign-in (' + status + '). Check the Nuxt logs above.',
      )
    }
    try {
      const response = await fetch(origin + '/sign-in', {
        redirect: 'manual',
        signal: AbortSignal.timeout(Math.min(remaining, 30_000)),
      })
      status = 'HTTP ' + response.status
      await response.body?.cancel()
      if (response.ok) {
        console.log('CasePacket dev admin: ' + origin + '/internal/overview')
        return
      }
    } catch (error) {
      status = error.cause?.code ?? error.message
    }
    await delay(1000)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length > 2) {
      throw new Error('The dev portal uses localhost:3000 and a fixed local database.')
    }
    const { args, options } = await prepareDevPortal()
    const server = spawn(process.execPath, args, { ...options, stdio: 'inherit' })
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.once(signal, () => server.kill(signal))
    }
    server.once('error', (error) => {
      console.error(error.message)
      process.exitCode = 1
    })
    server.once('exit', (code, signal) => {
      process.exitCode ??= code ?? (signal === 'SIGINT' ? 130 : 143)
    })
    if (server.pid) await waitForPortal(server)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

