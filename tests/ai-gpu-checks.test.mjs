import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import * as h3 from 'h3'
import { runAiHealthAlerts } from '../lib/ai-health-alerts.ts'
import { expireAiReports } from '../lib/ai-reporting-retention.ts'
import { readAiGpuChecks } from '../server/utils/ai-gpu-checks.ts'
import { updateAiReporting } from '../server/utils/ai-reporting.ts'

const hourMs = 3_600_000
const now = Math.floor(Date.now() / hourMs)
const adapter = {
  index: 0,
  name: 'NVIDIA GeForce RTX 4060 Laptop GPU',
  vendorId: 0x10de,
  deviceId: 0x28a0,
  kind: 'discrete',
  driverVersion: 2429272512,
  apiVersion: (1 << 22) | (3 << 12) | 280,
  totalBytes: 8 * 1024 ** 3,
  availableBytes: 7 * 1024 ** 3,
}
const gpuEvent = (patch = {}) => ({
  id: randomUUID(),
  kind: 'gpu_check',
  hour: now,
  schema_version: 1,
  gpu_check: {
    appVersion: '1.2.3',
    os: 'windows',
    osBuild: '10.0.26100',
    cpuModel: 'Intel Core i9-14900K',
    physicalCores: 24,
    performanceCores: 8,
    logicalCores: 32,
    installedRamBytes: 16 * 1024 ** 3,
    cpuWorker: 'avx2',
    vulkanWorkerSha256: 'd'.repeat(64),
    loaderPresent: true,
    outcome: 'ok',
    probeMs: 18,
    workerExitCode: null,
    adapters: [adapter],
    selectedBackend: 'cpu',
    reason: 'catalog_unpublished',
    runtimeFailure: null,
    integratedCheck: null,
    ...patch,
  },
})

async function fixture(t) {
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.batch(
    [
      "INSERT INTO user (id,email,name,email_verified) VALUES ('firm','firm@example.test','Firm admin',1), ('staff','staff@example.test','Staff',1), ('support','support@example.test','Support',1), ('inactive','inactive@example.test','Inactive',1)",
      "INSERT INTO customer_account (id,name,account_type,created_at) VALUES ('a','Sample Firm','organisation',1)",
      "INSERT INTO account_membership (account_id,user_id,role,created_at) VALUES ('a','firm','admin',1)",
      "INSERT INTO staff_access (user_id,role,active,created_at) VALUES ('staff','super_admin',1,1), ('support','support_operator',1,1), ('inactive','super_admin',0,1)",
    ],
    'write',
  )
  const installationId = randomUUID()
  const accountId = 'a'
  const consent = await updateAiReporting(db, 'firm', accountId, {
    action: 'enroll_usage',
    installationId,
    accountId,
  })
  assert.equal(consent.diagnostics, true)
  const send = (events) =>
    updateAiReporting(db, 'firm', accountId, {
      action: 'report',
      installationId,
      accountId,
      consentVersion: consent.consentVersion,
      events,
      partialAck: true,
    })
  return { db, send, installationId }
}

test('GPU reports use diagnostics consent and partial acknowledgements with strict fields and idempotent IDs', async (t) => {
  const { db, installationId, send } = await fixture(t)
  const good = gpuEvent()
  const metal = gpuEvent({
    os: 'macos',
    osBuild: '25C101',
    cpuModel: 'Apple M4 Pro',
    cpuWorker: null,
    loaderPresent: null,
    vulkanWorkerSha256: null,
    adapters: [],
    selectedBackend: 'metal',
    reason: 'selected',
    runtimeFailure: { jobId: randomUUID(), stage: 'load', code: 'metal_working_set_refused' },
  })
  const integrated = gpuEvent({
    adapters: [{ ...adapter, kind: 'integrated', name: 'AMD Radeon 890M Graphics' }],
    integratedCheck: { adapterIndex: 0, faster: false, cpuElapsedMs: 3300, gpuElapsedMs: 6900 },
  })
  const incomplete = gpuEvent({
    cpuModel: 'AMD Ryzen 9 9950X3D',
    adapters: [{ ...adapter, kind: 'integrated', name: 'Intel Arc 140V GPU' }],
    integratedCheck: { adapterIndex: 0, faster: null, cpuElapsedMs: 3300, gpuElapsedMs: null },
  })
  const invalid = [
    gpuEvent({
      adapters: incomplete.gpu_check.adapters,
      integratedCheck: { adapterIndex: 0, faster: null, cpuElapsedMs: 3300, gpuElapsedMs: 10 },
    }),
    { ...gpuEvent(), prompt: 'sample document text' },
    gpuEvent({ adapters: [{ ...adapter, path: 'C:\\Users\\secret' }] }),
    gpuEvent({ adapters: [{ ...adapter, name: 'NVIDIA GeForce RTX 4060 LAPTOP-PRIVATE' }] }),
    gpuEvent({ cpuModel: 'LAPTOP-PRIVATE' }),
    gpuEvent({
      runtimeFailure: { jobId: randomUUID(), stage: 'load', code: 'sample document text' },
    }),
    gpuEvent({
      runtimeFailure: { jobId: randomUUID(), stage: 'load', code: 'vulkan_worker_launch_failed' },
    }),
    gpuEvent({
      integratedCheck: { adapterIndex: 0, faster: false, cpuElapsedMs: 10, gpuElapsedMs: 20 },
    }),
    gpuEvent({ adapters: [adapter, adapter] }),
    gpuEvent({
      adapters: Array.from({ length: 17 }, (_, index) => ({ ...adapter, index, name: null })),
    }),
    gpuEvent({ osBuild: '10.0.26100\r\n' }),
  ]
  // Keep requests within the existing endpoint's byte limit.
  for (const record of invalid)
    assert.deepEqual(await send([record]), { accepted: [], rejected: [record.id] })
  assert.deepEqual(await send([good, metal, integrated, incomplete]), {
    accepted: [good.id, metal.id, integrated.id, incomplete.id],
  })
  assert.deepEqual(await send([good]), { accepted: [good.id] })
  const rows = (await db.execute('SELECT report FROM ai_reporting_gpu_check')).rows
  assert.equal(rows.length, 4)
  assert.deepEqual(JSON.parse(rows[0].report), good.gpu_check)
  assert(!JSON.stringify(rows).includes('PRIVATE'))
  await db.execute({
    sql: 'UPDATE ai_reporting_installation SET diagnostics=0 WHERE id=?',
    args: [installationId],
  })
  await assert.rejects(send([gpuEvent()]), { code: 'ACCESS_DENIED' })
  await updateAiReporting(db, 'firm', 'a', { action: 'delete', accountId: 'a' }, true)
  assert.equal(
    (await db.execute('SELECT count(*) AS count FROM ai_reporting_gpu_check')).rows[0].count,
    0,
  )
})

test('staff GPU report filters, detail, grouped counts and expiry use the same account scope', async (t) => {
  const { db, installationId, send } = await fixture(t)
  const good = gpuEvent()
  const failed = gpuEvent({
    outcome: 'loader_missing',
    loaderPresent: false,
    adapters: [],
    workerExitCode: 0xc0000135,
    reason: 'probe_failed',
  })
  await send([good, failed])
  const filters = {
    outcome: 'ok',
    vendor: '0x10de',
    model: 'nvidia geforce rtx 4060 laptop gpu',
    driver: String(adapter.driverVersion),
    osBuild: '10.0.26100',
    appVersion: '1.2.3',
    from: new Date().toISOString().slice(0, 10),
    to: new Date().toISOString().slice(0, 10),
    report: good.id,
    installation: installationId,
  }
  const list = await readAiGpuChecks(db, 'staff', filters)
  assert.equal(list.rows.length, 1)
  assert.equal(list.rows[0].accountHref, '/internal/organisations/a')
  assert.equal(list.groups[0].model, adapter.name)
  assert.equal(list.groups[0].count, 1)
  assert.deepEqual(list.detail.report, good.gpu_check)
  assert.equal((await readAiGpuChecks(db, 'staff', { vendor: '0x1002' })).rows.length, 0)
  assert.equal(
    (await readAiGpuChecks(db, 'staff', { outcome: 'loader_missing' })).rows[0].id,
    failed.id,
  )
  await db.execute("DELETE FROM account_membership WHERE user_id='firm'")
  assert.equal((await readAiGpuChecks(db, 'staff', filters)).detail, null)
  assert.equal(
    (
      await db.execute(
        "SELECT COUNT(*) AS count FROM audit_event WHERE event_type='ai_reporting.gpu_check_read'",
      )
    ).rows[0].count,
    4,
  )
  await expireAiReports(db, Date.now() + 91 * 24 * hourMs)
  assert.equal(
    (await db.execute('SELECT count(*) AS count FROM ai_reporting_gpu_check')).rows[0].count,
    0,
  )
})

test('only active super administrators can open the GPU reports staff endpoint', async (t) => {
  const { db, send } = await fixture(t)
  const sent = gpuEvent()
  await send([sent])
  const name = 'casepacketGpuAccessFixture'
  globalThis[name] = db
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (['../../../lib/db', '../../lib/db', './db'].includes(specifier)) {
        return {
          shortCircuit: true,
          url: 'data:text/javascript,export const client=globalThis.' + name,
        }
      }
      if (specifier === '../../lib/auth') {
        return {
          shortCircuit: true,
          url: "data:text/javascript,export const auth={api:{getSession:async({headers})=>{const id=headers.get('x-local-test-user');return id?{user:{id,emailVerified:true}}:null}}}",
        }
      }
      return nextResolve(
        specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier) ? specifier + '.ts' : specifier,
        context,
      )
    },
  })
  t.after(() => {
    hooks.deregister()
    delete globalThis[name]
  })
  for (const key of ['defineEventHandler', 'getQuery', 'setHeader', 'setResponseStatus']) {
    globalThis[key] = h3[key]
    t.after(() => delete globalThis[key])
  }
  t.mock.method(console, 'warn', () => {})
  const { default: route } = await import('../server/api/internal/ai-gpu-checks.get.ts')
  const app = h3.createApp()
  app.use(h3.createRouter().get('/api/internal/ai-gpu-checks', route).handler)
  const request = h3.toWebHandler(app)
  for (const [user, status] of [
    [null, 401],
    ['firm', 403],
    ['support', 403],
    ['inactive', 403],
    ['staff', 200],
  ]) {
    const response = await request(
      new Request('http://local.test/api/internal/ai-gpu-checks', {
        headers: user ? { 'x-local-test-user': user } : {},
      }),
    )
    assert.equal(response.status, status, user)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const body = await response.json()
    if (status === 200) assert.equal(body.rows[0].id, sent.id)
    else assert(!JSON.stringify(body).includes(sent.id))
  }
})

test('GPU health alerts count probe failures and job fallbacks across eligible accounts', async (t) => {
  const { db } = await fixture(t)
  const at = (now - 1) * hourMs
  for (let index = 0; index < 5; index++) {
    const accountId = 'health-' + index
    const installationId = randomUUID()
    const events = [
      gpuEvent({ outcome: 'timeout', adapters: [], reason: 'probe_failed' }),
      gpuEvent({
        runtimeFailure: { jobId: randomUUID(), stage: 'inference', code: 'vulkan_device_lost' },
      }),
      gpuEvent({ outcome: 'zero_adapters', adapters: [], reason: 'probe_failed' }),
    ]
    await db.batch(
      [
        {
          sql: "INSERT INTO customer_account (id,name,account_type,created_at) VALUES (?,'Synthetic','personal',1)",
          args: [accountId],
        },
        {
          sql: "INSERT INTO account_membership (account_id,user_id,role,created_at) VALUES (?,'firm','owner',1)",
          args: [accountId],
        },
        {
          sql: "INSERT INTO ai_reporting_installation (id,account_id,user_id,enabled,diagnostics,consent_version,updated_at) VALUES (?,?,'firm',1,1,1,1)",
          args: [installationId, accountId],
        },
        ...events.map(({ id, gpu_check }) => ({
          sql: 'INSERT INTO ai_reporting_gpu_check (installation_id,id,hour,received_at,report) VALUES (?,?,?,?,?)',
          args: [installationId, id, now - 1, at, JSON.stringify(gpu_check)],
        })),
      ],
      'write',
    )
  }
  const alerts = []
  await runAiHealthAlerts(db, now * hourMs, (alert) => alerts.push(alert))
  assert.deepEqual(alerts, [{ metric: 'gpu_check_failures', windowStart: at, count: 10 }])
})
