import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@libsql/client'
import { registerHooks } from 'node:module'
import * as h3 from 'h3'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { runCloudAi, cloudAiReport, cloudAiExchange } from '../server/utils/cloud-ai.ts'

test('internal Cloud AI binds scope, caps spend and archives both directions', async (t) => {
  const db = createClient({ url: 'file::memory:?cache=shared' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  const access = {
    actor: 'user',
    account: 'team',
    matter: 'a'.repeat(64),
    model: 'glm5.3-flash',
    terms: 'synthetic',
    permitSecret: 'fixture-approval-secret',
    apiKey: 'dummy',
    cap: 5,
    until: Date.now() + 60000,
  }
  const base = { accountId: 'team', matterRef: access.matter }
  let sent = 0
  let sentBody
  let next = {}
  const send = async (url, request) => {
    sent++
    sentBody = request.body
    assert.equal(request.redirect, 'error')
    assert.equal(url, 'https://api.sarvam.ai/v2/chat/completions')
    assert.ok(!request.body.includes(access.matter))
    const submitted = JSON.parse(request.body)
    assert.equal(submitted.model, access.model)
    assert.equal(submitted.reasoning_effort, access.model === 'glm5.3-flash' ? 'low' : 'none')
    return Response.json({
      model: access.model,
      choices: [
        {
          finish_reason: 'stop',
          message: { content: JSON.stringify(next), reasoning_content: 'private' },
        },
      ],
    })
  }
  const run = (body) => runCloudAi(db, access, { ...base, ...body }, send)
  const { permit, remaining } = await run({ action: 'policy' })
  assert.equal(remaining, 5)
  const draft = {
    action: 'run',
    requestId: randomUUID(),
    permit,
    input: {
      kind: 'bail',
      text: 'Example record',
      format: 'Regular bail',
      instructionsText: 'Preserve disputed facts',
    },
  }
  for (const bad of [
    { accountId: 'elsewhere' },
    { matterRef: 'x' },
    { permit: '' },
    { input: { kind: 'unknown' } },
  ]) {
    await assert.rejects(run({ ...draft, ...bad }))
  }
  assert.equal(sent, 0)
  next = { draft: 'A synthetic review copy' }
  assert.deepEqual((await run(draft)).result, next)
  await assert.rejects(run(draft))
  const row = (await db.execute('SELECT * FROM cloud_request JOIN cloud_call ON id=request_id'))
    .rows[0]
  for (const field of ['submitted', 'sent', 'received', 'delivered']) {
    assert.equal(typeof row[field], 'string')
    assert.ok(!row[field].includes(access.permitSecret))
    assert.ok(!row[field].includes(access.apiKey))
    assert.ok(!row[field].includes(permit))
  }
  assert.deepEqual(JSON.parse(row.submitted).input, draft.input)
  assert.equal(row.sent, sentBody)
  assert.deepEqual(JSON.parse(row.delivered), next)
  assert.equal(JSON.parse(row.received).content, JSON.stringify(next))
  assert.ok(!row.received.includes('private'))
  await assert.rejects(
    runCloudAi(
      db,
      { ...access, permitSecret: 'rotated' },
      { ...base, ...draft, requestId: randomUUID() },
      send,
    ),
  )
  assert.equal(sent, 1)
  for (const kind of ['notice', 'reply']) {
    assert.deepEqual(
      (await run({ ...draft, requestId: randomUUID(), input: { ...draft.input, kind } })).result,
      next,
    )
  }
  const input = { kind: 'judgment', pages: [{ page: 200, text: 'Relief declined.' }] }
  next = {
    points: [
      { section: 'Decision', page: 199, text: 'Relief declined.', quote: 'Relief declined.' },
    ],
  }
  await assert.rejects(run({ ...draft, requestId: randomUUID(), input }))
  next.points[0].page = 200
  assert.deepEqual((await run({ ...draft, requestId: randomUUID(), input })).result, next)
  await assert.rejects(run({ ...draft, requestId: randomUUID() }))
  assert.equal(sent, 5)
  assert.equal((await run({ action: 'policy' })).remaining, 0)
  // A route change needs a fresh preview even for an otherwise identical selection.
  access.model = 'deepseekv4.1-flash-1017'
  access.cap = 6
  await assert.rejects(run({ ...draft, requestId: randomUUID() }))
  const revised = await run({ action: 'policy' })
  assert.equal(revised.remaining, 1)
  next = { draft: 'A new proposal' }
  const answer = await run({ ...draft, requestId: randomUUID(), permit: revised.permit })
  assert.deepEqual(answer.result, next)
  assert.equal(sent, 6)
  assert.equal((await db.execute('SELECT count(*) AS n FROM cloud_credit_use')).rows[0].n, 0)
  access.until = Date.now() - 1
  await assert.rejects(run({ action: 'policy' }))
})

test('shared analysis tasks preserve quoted pages, questions and usage without live dispatch', async (t) => {
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  const access = {
    actor: 'user',
    account: 'team',
    matter: 'a'.repeat(64),
    permitSecret: 'fixture-approval-secret',
    apiKey: 'dummy',
    terms: 'internal',
    model: 'deepseekv4.1-flash-1017',
    cap: 10,
    until: Date.now() + 60000,
  }
  const base = { accountId: access.account, matterRef: access.matter }
  const { permit } = await runCloudAi(db, access, { ...base, action: 'policy' }, () =>
    assert.fail('unexpected dispatch'),
  )
  const pages = [{ page: 12, text: 'The appeal was dismissed.' }]
  const question = 'What happened to the appeal?'
  const answer = {
    points: [{ section: 'Finding', page: 12, quote: 'appeal was dismissed', text: 'Dismissed.' }],
  }
  let calls = 0
  const run = async (input, id = randomUUID()) =>
    runCloudAi(
      db,
      access,
      { ...base, action: 'run', permit, requestId: id, input },
      async (_, request) => {
        calls++
        const payload = JSON.parse(request.body)
        assert.deepEqual(JSON.parse(payload.messages[1].content), input)
        return Response.json({
          model: access.model,
          usage: {
            prompt_tokens: 100,
            prompt_tokens_details: { cached_tokens: 20 },
            completion_tokens: 40,
            completion_tokens_details: { reasoning_tokens: 4 },
          },
          choices: [
            {
              finish_reason: 'stop',
              message: { content: JSON.stringify(answer), reasoning_content: 'private' },
            },
          ],
        })
      },
    )
  for (const bad of [
    { kind: 'question', pages },
    { kind: 'verification', question: ' ', pages },
    { kind: 'brief', pages: [] },
    { kind: 'constructor', pages },
    { kind: 'toString', pages },
  ])
    await assert.rejects(run(bad))
  assert.equal(calls, 0)
  const id = randomUUID()
  const input = { kind: 'question', pages, question }
  assert.deepEqual((await run(input, id)).result, answer)
  for (const kind of ['summary', 'facts', 'brief', 'chronology', 'verification']) {
    assert.deepEqual(
      (await run({ kind, pages, ...(kind === 'verification' ? { question } : {}) })).result,
      answer,
    )
  }
  answer.points[0].quote = 'unsupported'
  await assert.rejects(run(input))
  const report = await cloudAiReport(db, 1)
  assert.equal(report.requests, 7)
  assert.equal(report.calls, 7)
  assert.equal(report.cost, 7 * (80 * 14 + 20 * 0.25 + 40 * 55))
  assert.equal(report.inputs, 700)
  assert.equal(report.outputs, 280)
  assert.equal(report.unpriced, 0)
  assert.equal(report.chargedMilli, 0)
  assert.equal(report.heldMilli, 0)
  assert.equal(report.failed, 1)
  assert.equal(report.rows.filter((r) => r.status === 'failed').length, 1)
  assert.ok(!JSON.stringify(report).includes('appeal'))
  const detail = await cloudAiExchange(db, id)
  assert.deepEqual(detail.input, input)
  assert.equal(detail.question, question)
  assert.equal(detail.delivered.points[0].text, 'Dismissed.')
  assert.equal(detail.calls[0].received.usage.completion_tokens, 40)
  assert.ok(!JSON.stringify(detail).includes('private'))
  const failed = await cloudAiExchange(db, report.rows.find((r) => r.status === 'failed').id)
  assert.equal(failed.delivered, null)
  assert.equal(failed.calls[0].received.content, JSON.stringify(answer))
  await assert.rejects(cloudAiExchange(db, randomUUID()))
  await db.execute({ sql: "UPDATE cloud_request SET submitted='[]' WHERE id=?", args: [id] })
  await assert.rejects(cloudAiExchange(db, id))
})

test('only active superadmins can read the archive, with no extra reviewer grant', async (t) => {
  const db = createClient({ url: 'file::memory:' })
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.executeMultiple(
    "INSERT INTO user(id,email,name,email_verified) VALUES ('staff','admin@example.test','Admin',1),('support','support@example.test','Support',1),('inactive','inactive@example.test','Inactive',1),('analyst','analyst@example.test','Analyst',1),('billing','billing@example.test','Billing',1); INSERT INTO staff_access(user_id,role,active,created_at) VALUES ('staff','super_admin',1,1),('support','support_operator',1,1),('inactive','super_admin',0,1),('analyst','product_analyst',1,1),('billing','billing_operator',1,1);",
  )
  globalThis.testCloudPortal = db
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (['../../../lib/db', '../../lib/db', './db'].includes(specifier))
        return {
          shortCircuit: true,
          url: 'data:text/javascript,export const client=globalThis.testCloudPortal',
        }
      if (specifier === '../../lib/auth')
        return {
          shortCircuit: true,
          url: "data:text/javascript,export const auth={api:{getSession:async({headers})=>{const id=headers.get('x-user');return id?{user:{id,emailVerified:true}}:null}}}",
        }
      return next(
        specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier) ? specifier + '.ts' : specifier,
        context,
      )
    },
  })
  const globals = ['defineEventHandler', 'getQuery', 'setHeader', 'setResponseStatus']
  t.after(() => {
    hooks.deregister()
    db.close()
    delete globalThis.testCloudPortal
    for (const key of globals) delete globalThis[key]
  })
  for (const key of globals) globalThis[key] = h3[key]
  t.mock.method(console, 'warn', () => {})
  const access = {
    actor: 'user',
    account: 'team',
    matter: 'a'.repeat(64),
    permitSecret: 'fixture-approval-secret',
    apiKey: 'dummy',
    terms: 'internal',
    model: 'glm5.3-flash',
    cap: 1,
    until: Date.now() + 60000,
  }
  const base = { accountId: 'team', matterRef: access.matter }
  const id = randomUUID()
  const fake = async () =>
    Response.json({
      model: access.model,
      choices: [{ finish_reason: 'stop', message: { content: '{"draft":"synthetic reply"}' } }],
    })
  const { permit } = await runCloudAi(db, access, { ...base, action: 'policy' }, fake)
  await runCloudAi(
    db,
    access,
    {
      ...base,
      action: 'run',
      permit,
      requestId: id,
      input: { kind: 'reply', text: 'fixture', format: 'reply', instructionsText: 'respond' },
    },
    fake,
  )
  const { default: route } = await import('../server/api/internal/cloud-ai.get.ts')
  const handler = h3.toWebHandler(h3.createApp().use(route))
  const read = (user, path = '') =>
    handler(new Request('http://local.test/' + path, { headers: user ? { 'x-user': user } : {} }))
  for (const [user, status] of [
    [null, 401],
    ['firm', 403],
    ['support', 403],
    ['analyst', 403],
    ['billing', 403],
    ['inactive', 403],
    ['staff', 200],
  ]) {
    const response = await read(user, '?id=' + id)
    assert.equal(response.status, status, user)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const body = await response.json()
    if (status === 200) assert.equal(body.exchange.delivered.draft, 'synthetic reply')
    else assert.ok(!body.exchange)
  }
  const report = await (await read('staff')).json()
  assert.equal(report.report.unpriced, 1)
  assert.equal(report.report.cost, null)
  assert.ok(!JSON.stringify(report).includes('synthetic reply'))
  const audit = (await db.execute("SELECT * FROM audit_event WHERE event_type='cloud_ai.read'"))
    .rows
  assert.equal(audit.length, 2)
  assert.ok(audit.some((r) => r.actor_user_id === 'staff' && r.subject_id === id))
  assert.ok(!JSON.stringify(audit).includes('synthetic reply'))
  const { default: writeRoute } = await import('../server/api/internal/cloud-ai.post.ts')
  const write = h3.toWebHandler(h3.createApp().use(writeRoute))
  const origin = new URL(process.env.BETTER_AUTH_URL || 'http://localhost:3000').origin
  const post = (user, from = origin, body = {}) =>
    write(
      new Request(origin + '/api/internal/cloud-ai', {
        method: 'POST',
        headers: {
          origin: from,
          host: new URL(origin).host,
          'x-forwarded-proto': new URL(origin).protocol.slice(0, -1),
          'content-type': 'application/json',
          'x-user': user,
        },
        body: JSON.stringify(body),
      }),
    )
  for (const user of ['support', 'analyst', 'billing', 'inactive'])
    assert.equal((await post(user)).status, 403)
  assert.equal((await post('staff', 'https://elsewhere.invalid')).status, 403)
  assert.equal((await post('staff')).status, 422)
  const resetsAt = Date.now() + 60000
  await db.execute(
    "INSERT INTO customer_account(id,name,account_type,personal_owner_user_id,created_at) VALUES ('sample','Sample','personal','support',1)",
  )
  await db.execute({
    sql: "INSERT INTO licence_trial(account_id,started_by_user_id,started_at,expires_at) VALUES ('sample','support',?,?)",
    args: [Date.now() - 5000, resetsAt],
  })
  const edit = {
    account: 'sample',
    operationId: randomUUID(),
    action: 'add',
    amountMilli: 1250,
    poolMilli: 200000,
    resetsAt,
    reason: 'Correction',
  }
  const saved = await post('staff', origin, edit)
  assert.equal(saved.status, 200)
  assert.equal((await saved.json()).poolMilli, 201250)
  assert.equal((await post('staff', origin, edit)).status, 409)
  for (const path of ['?q=staff', '?account=team&actor=user']) {
    assert.equal((await read('support', path)).status, 403)
    assert.equal((await read('staff', path)).status, 200)
  }
  for (const path of [
    '?actor=other',
    '?q=',
    '?account=a&account=b',
    '?days=3',
    '?status=unknown',
    '?model=bad',
  ])
    assert.equal((await read('staff', path)).status, 400)
  assert.equal(
    (await db.execute("SELECT * FROM audit_event WHERE event_type='cloud_ai.read'")).rows.length,
    4,
  )
})
