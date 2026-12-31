import type { Client, Transaction } from '@libsql/client'
import { applicationFailure } from './application-error.ts'
import {
  activeLicenceSeat,
  currentLicenceTerm,
  endOfAccess,
  seatWithinCapacity,
} from './licence-terms.ts'
import { workspaceTrialAccess } from './licence-trials.ts'
import { runLicenceWrite } from './licence-write.ts'

type Reader = Pick<Client, 'execute'>
type Usage = { input: number; output: number }

export function cloudMilliCredits({ input, output }: Usage) {
  const cost = input + 4 * output
  if (![input, output, cost].every((n) => Number.isSafeInteger(n) && n >= 0))
    applicationFailure(422)
  return cost
}

// Follow staff revisions back to the original paid period. Editing dates or
// assigning extra devices must never mint another allowance.
export async function paidPeriod(db: Reader, account: string, termId: string, now: number) {
  const {
    rows: [p],
  } = await db.execute({
    sql: `WITH RECURSIVE chain(id) AS (
      SELECT ?1 UNION SELECT t.supersedes_id FROM licence_term t JOIN chain ON t.id=chain.id
      WHERE t.account_id=?2 AND t.supersedes_id IS NOT NULL
    ) SELECT p.* FROM chain JOIN licence_term t ON t.id=chain.id
      JOIN licence_purchase p ON p.id=t.purchase_id AND p.account_id=t.account_id
      WHERE p.account_id=?2 AND p.status='paid' AND p.paid_from<=?3 AND p.paid_through>?3`,
    args: [termId, account, now],
  })
  if (!p) return null
  const anchor = Number(p.paid_from)
  let start = anchor
  for (let month = 1; month <= Number(p.access_months); month++) {
    const end = Math.min(endOfAccess(anchor, month), Number(p.paid_through))
    if (now < end) {
      // Each paid change stores the effective allowance for its first month and
      // subsequent months. Keep the original purchase ID for outstanding holds.
      const {
        rows: [change],
      } = await db.execute({
        sql: `SELECT l.value FROM licence_adjustment a, json_each(a.change_quote,'$.lines') l
          WHERE a.account_id=? AND a.status='paid' AND a.paid_at<=?
            AND json_extract(l.value,'$.purchaseId')=?
          ORDER BY a.rowid DESC LIMIT 1`,
        args: [account, now, p.id!],
      })
      const line = change ? JSON.parse(String(change.value)) : null
      const seats = Number(line?.seats ?? p.quantity)
      const pass = String(line?.pass ?? p.cloud_pass ?? '')
      const credits = Number(line?.credits ?? p.monthly_cloud_credits)
      const firstMilli = line?.periodStart === start ? Number(line.firstMilli) : null
      return { start, end, p, month, seats, pass, credits, firstMilli }
    }
    start = end
  }
  return null
}

// A null actor is the account-wide read view. Spending always checks a member.
async function allowance(
  db: Reader,
  account: string,
  actor: string | null,
  firm: boolean,
  now: number,
) {
  const term = await currentLicenceTerm(db, account, now)
  if (term) {
    if (term.source !== 'purchase') return null
    const period = await paidPeriod(db, account, term.id, now)
    if (!period) return null
    const { start, end, p, seats, pass, credits, firstMilli } = period
    const units = firm ? Math.min(term.seatQuantity, seats) : 1
    if (firm && actor !== null) {
      const seat = await activeLicenceSeat(db, account, actor)
      if (!seat || !(await seatWithinCapacity(db, account, seat.id, units))) return null
    }
    return {
      kind: 'paid',
      start,
      expires: Math.min(end, term.endsAt),
      id: 'pass:' + p.id + ':' + start,
      pass: pass || null,
      amount: Math.min(firstMilli ?? Infinity, credits * 1000 * units),
    }
  }
  const {
    rows: [trial],
  } = await db.execute({
    sql: 'SELECT * FROM licence_trial WHERE account_id=? AND started_at<=? AND expires_at>?',
    args: [account, now, now],
  })
  if (trial) {
    if (actor !== null) {
      const access = await workspaceTrialAccess(db, account, actor, now)
      if (!access.participant || (!firm && trial.started_by_user_id !== actor)) return null
    }
    return {
      kind: 'trial',
      start: Number(trial.started_at),
      expires: Number(trial.expires_at),
      id: 'trial',
      pass: null,
      amount: firm ? 500000 : 200000,
    }
  }
  if (firm || actor === null) return null
  const {
    rows: [student],
  } = await db.execute({
    sql: `SELECT * FROM cloud_credit_grant WHERE account_id=? AND id=? AND kind='student'
      AND revoked_at IS NULL AND starts_at<=? AND expires_at>?`,
    args: [account, 'student:' + actor, now, now],
  })
  return student
    ? {
        kind: 'student',
        start: Number(student.starts_at),
        expires: Number(student.expires_at),
        id: String(student.id),
        pass: null,
        amount: Number(student.amount_milli),
      }
    : null
}

// A terminated function cannot run its catch block. Allow twice Netlify's
// execution window and recover only undelivered requests with matching holds.
async function recoverInterruptedRequests(
  db: Client | Transaction,
  account: string,
  cutoff: number,
) {
  return creditWrite(db, async (tx) => {
    const { rows } = await tx.execute({
      sql: `UPDATE cloud_request AS r SET status='failed'
        WHERE r.account_id=?1 AND r.status='reserved' AND r.delivered IS NULL
          AND r.created_ms<=?2 AND json_valid(r.submitted)
          AND EXISTS (
            SELECT 1 FROM cloud_credit_use u
            WHERE u.account_id=r.account_id AND u.actor_id=r.actor_id
              AND u.request_id=json_extract(r.submitted,'$.requestId')
              AND u.charged_milli IS NULL AND u.created_at<=?2
          )
        RETURNING json_extract(submitted,'$.requestId') AS request_id`,
      args: [account, cutoff],
    })
    for (const row of rows) await settleCloudCredits(tx, account, String(row.request_id), [])
  })
}

async function balances(db: Client | Transaction, account: string, actor: string, now: number) {
  const {
    rows: [member],
  } = await db.execute({
    sql: `SELECT m.role,m.cloud_cap_milli,a.account_type FROM account_membership m
      JOIN customer_account a ON a.id=m.account_id WHERE m.account_id=? AND m.user_id=?`,
    args: [account, actor],
  })
  if (!member) applicationFailure(403)
  const firm = member.account_type === 'organisation'
  const cap = firm && member.cloud_cap_milli != null ? Number(member.cloud_cap_milli) : null
  const period =
    firm || member.role === 'owner' ? await allowance(db, account, actor, firm, now) : null
  return sourceBalances(db, account, actor, period, cap, now)
}

async function sourceBalances(
  db: Client | Transaction,
  account: string,
  actor: string | null,
  period: Awaited<ReturnType<typeof allowance>>,
  cap: number | null,
  now: number,
) {
  // Derive one included allowance from the existing licence. No scheduled
  // rollover job or per-device grants. Read all unexpired packs in one query.
  // An expired pack's hold can still count against a Chamber member's cap.
  // Check for interrupted requests across all sources on the account.
  const cutoff = now - 120_000
  const readSources = async () =>
    period
      ? (
          await db.execute({
            sql: `WITH sources(id,amount,expires) AS (
      SELECT ?1,?2,?3 UNION ALL
      SELECT id,amount_milli,expires_at FROM cloud_credit_grant
      WHERE account_id=?4 AND ?5='paid' AND kind='topup'
        AND revoked_at IS NULL AND starts_at<=?6 AND expires_at>?6
    ) SELECT s.*,SUM(CASE WHEN u.charged_milli IS NULL THEN u.reserved_milli ELSE 0 END) held,
        EXISTS (SELECT 1 FROM cloud_credit_use h
          WHERE h.account_id=?4 AND h.charged_milli IS NULL AND h.created_at<=?7
          AND EXISTS (SELECT 1 FROM cloud_request r WHERE r.account_id=?4
            AND r.status='reserved' AND r.created_ms<=?7 AND r.delivered IS NULL)) interrupted,
        SUM(u.charged_milli) charged,
        (SELECT SUM(delta_milli) FROM cloud_credit_adjustment a WHERE a.account_id=?4 AND a.source_id=s.id) adjusted
        FROM sources s
      LEFT JOIN cloud_credit_use u ON u.account_id=?4 AND u.source_id=s.id
      GROUP BY s.id,s.amount,s.expires ORDER BY s.expires,s.id`,
            args: [period.id, period.amount, period.expires, account, period.kind, now, cutoff],
          })
        ).rows
      : []
  let sources = await readSources()
  if (sources[0]?.interrupted) {
    await recoverInterruptedRequests(db, account, cutoff)
    // Another balance check may have recovered the same request first.
    sources = await readSources()
  }
  let poolMilli = 0
  let heldMilli = 0
  let chargedMilli = 0
  let topUpMilli = 0
  const available = []
  for (const source of sources) {
    const held = Number(source.held ?? 0)
    const spent = Number(source.charged ?? 0)
    const free = Math.max(0, Number(source.amount) + Number(source.adjusted ?? 0) - held - spent)
    heldMilli += held
    chargedMilli += spent
    poolMilli += free
    if (source.id !== period?.id) topUpMilli += free
    available.push({ id: String(source.id), free, expires: Number(source.expires) })
  }
  let availableMilli = poolMilli
  if (cap !== null && period) {
    const {
      rows: [r],
    } = await db.execute({
      sql: `SELECT SUM(COALESCE(u.charged_milli,u.reserved_milli)-COALESCE(a.delta_milli,0)) used
        FROM cloud_credit_use u LEFT JOIN cloud_credit_adjustment a USING(account_id,request_id,source_id)
        WHERE u.account_id=? AND u.actor_id=? AND u.period_start=?`,
      args: [account, actor, period.start],
    })
    availableMilli = Math.min(poolMilli, Math.max(0, cap - Number(r?.used ?? 0)))
  }
  const balance = {
    kind: period?.kind ?? null,
    pass: period?.pass ? String(period.pass) : null,
    resetsAt: period?.expires ?? null,
    includedMilli: period?.amount ?? 0,
    topUpMilli,
    heldMilli,
    chargedMilli,
    poolMilli,
    capMilli: cap,
    availableMilli,
    nextExpiry: available.find((s) => s.free > 0)?.expires ?? null,
  }
  return { balance, available, period }
}

export async function cloudBalance(db: Client, account: string, actor: string, now = Date.now()) {
  return (await balances(db, account, actor, now)).balance
}

export async function cloudAccountBalance(db: Client, account: string, firm: boolean, now: number) {
  const period = await allowance(db, account, null, firm, now)
  return (await sourceBalances(db, account, null, period, null, now)).balance
}

// One audit record per operation, one signed line per affected credit source.
// The original usage, archive and provider cost remain intact.
export async function adjustCloudCredits(
  db: Client,
  staff: string,
  input: Record<string, unknown>,
) {
  const { account, operationId, action, amountMilli, archiveId, reason } = input
  if (
    typeof account !== 'string' ||
    !account ||
    typeof operationId !== 'string' ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(operationId) ||
    typeof reason !== 'string' ||
    !reason.trim() ||
    reason.length > 500 ||
    (action !== 'add' && action !== 'deduct' && action !== 'refund') ||
    typeof amountMilli !== 'number' ||
    !Number.isSafeInteger(amountMilli) ||
    amountMilli <= 0 ||
    (action === 'refund' ? typeof archiveId !== 'string' || !archiveId : archiveId != null)
  )
    applicationFailure(422)
  return runLicenceWrite(db, async (tx) => {
    const now = Date.now()
    const {
      rows: [admin],
    } = await tx.execute({
      sql: "SELECT 1 FROM staff_access WHERE user_id=? AND role='super_admin' AND active=1",
      args: [staff],
    })
    if (!admin) applicationFailure(403)
    const {
      rows: [customer],
    } = await tx.execute({
      sql: 'SELECT account_type FROM customer_account WHERE id=?',
      args: [account],
    })
    if (!customer) applicationFailure(404)
    const period = await allowance(tx, account, null, customer.account_type === 'organisation', now)
    if (!period || period.expires !== input.resetsAt) applicationFailure(409)
    const { balance, available } = await sourceBalances(tx, account, null, period, null, now)
    const before = balance.poolMilli
    const delta = action === 'deduct' ? -amountMilli : amountMilli
    const after = before + delta
    if (before !== input.poolMilli || after < 0 || !Number.isSafeInteger(after))
      applicationFailure(409)
    const lines: { source: string; delta: number }[] = []
    let requestId: string | null = null
    if (action === 'refund') {
      const { rows } = await tx.execute({
        sql: `SELECT u.source_id,u.request_id,u.charged_milli,a.operation_id FROM cloud_request r
          JOIN cloud_credit_use u ON u.account_id=r.account_id AND u.actor_id=r.actor_id
            AND u.request_id=json_extract(r.submitted,'$.requestId')
          LEFT JOIN cloud_credit_adjustment a ON a.account_id=u.account_id AND a.request_id=u.request_id AND a.source_id=u.source_id
          WHERE r.account_id=? AND r.id=? AND r.status='complete'`,
        args: [account, String(archiveId)],
      })
      for (const row of rows) {
        if (row.operation_id || row.charged_milli === null) applicationFailure(409)
        if (!row.charged_milli) continue
        if (!available.some((s) => s.id === row.source_id)) applicationFailure(409)
        requestId = String(row.request_id)
        lines.push({ source: String(row.source_id), delta: Number(row.charged_milli) })
      }
      if (lines.reduce((n, l) => n + l.delta, 0) !== amountMilli) applicationFailure(409)
    } else if (action === 'add') {
      lines.push({ source: period.id, delta })
    } else {
      let left = amountMilli
      for (const s of available) {
        const take = Math.min(left, s.free)
        if (take) lines.push({ source: s.id, delta: -take })
        left -= take
        if (!left) break
      }
    }
    const event = await tx.execute({
      sql: `INSERT INTO audit_event(id,account_id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at)
        VALUES(?,?,?,?,'cloud_credit',?,?,?) ON CONFLICT(id) DO NOTHING`,
      args: [
        operationId,
        account,
        staff,
        'cloud_credit.' + action,
        requestId ?? account,
        JSON.stringify({
          reason: reason.trim(),
          deltaMilli: delta,
          beforeMilli: before,
          afterMilli: after,
          archiveId,
        }),
        now,
      ],
    })
    if (!event.rowsAffected) applicationFailure(409)
    for (const line of lines)
      await tx.execute({
        sql: 'INSERT INTO cloud_credit_adjustment (operation_id,account_id,source_id,request_id,delta_milli) VALUES (?,?,?,?,?)',
        args: [operationId, account, line.source, requestId, line.delta],
      })
    const actual = (await sourceBalances(tx, account, null, period, null, now)).balance.poolMilli
    if (actual !== after) applicationFailure(409)
    await tx.commit()
    return { operationId, deltaMilli: delta, poolMilli: after }
  })
}

export const cloudCreditPacks = [
  { paise: 4900, credits: 750 },
  { paise: 9900, credits: 1600 },
  { paise: 24900, credits: 4250 },
] as const
export const topUpLifetime = 90 * 86400000

// Billing managers can pay for their firm without occupying a seat.
export async function cloudPassEnd(db: Reader, account: string, now: number) {
  const term = await currentLicenceTerm(db, account, now)
  if (term?.source !== 'purchase') return null
  const period = await paidPeriod(db, account, term.id, now)
  return period ? Math.min(term.endsAt, Number(period.p.paid_through)) : null
}

// Only called from trusted verification code, never with a client-supplied credit amount.
export async function recordCloudGrant(
  tx: Transaction,
  account: string,
  proof:
    | { kind: 'topup'; paymentId: string; paise: number; paidAt: number }
    | { kind: 'student'; userId: string; startsAt: number; expiresAt: number },
) {
  const pack = proof.kind === 'topup'
  const start = pack ? proof.paidAt : proof.startsAt
  const expires = pack ? start + topUpLifetime : proof.expiresAt
  const credits = pack ? cloudCreditPacks.find((p) => p.paise === proof.paise)?.credits : 100
  const reference = pack ? proof.paymentId : proof.userId
  if (
    !credits ||
    !reference ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(expires) ||
    expires <= start
  )
    applicationFailure(422)
  const id = proof.kind + ':' + reference
  const {
    rows: [prior],
  } = await tx.execute({ sql: 'SELECT * FROM cloud_credit_grant WHERE id=?', args: [id] })
  if (prior) {
    if (
      prior.account_id !== account ||
      prior.amount_milli !== credits * 1000 ||
      prior.starts_at !== start ||
      prior.expires_at !== expires
    )
      applicationFailure(409)
    return false
  }
  if (pack) {
    if (!(await cloudPassEnd(tx, account, start))) applicationFailure(403)
  } else {
    const owner = await tx.execute({
      sql: "SELECT 1 FROM customer_account WHERE id=? AND account_type='personal' AND personal_owner_user_id=?",
      args: [account, reference],
    })
    if (!owner.rows.length) applicationFailure(403)
  }
  await tx.execute({
    sql: 'INSERT INTO cloud_credit_grant (id,account_id,kind,amount_milli,starts_at,expires_at) VALUES (?,?,?,?,?,?)',
    args: [id, account, proof.kind, credits * 1000, start, expires],
  })
  return true
}

export async function setCloudMemberCap(
  db: Client,
  account: string,
  actor: string,
  input: Record<string, unknown>,
) {
  const { userId, capMilli } = input
  if (
    typeof userId !== 'string' ||
    !userId ||
    (capMilli !== null &&
      (typeof capMilli !== 'number' || !Number.isSafeInteger(capMilli) || capMilli < 0))
  )
    applicationFailure(422)
  const result = await db.execute({
    sql: `UPDATE account_membership SET cloud_cap_milli=? WHERE account_id=? AND user_id=?
      AND EXISTS (SELECT 1 FROM account_membership m JOIN customer_account a ON a.id=m.account_id
        WHERE m.account_id=? AND m.user_id=? AND m.role IN ('owner','admin') AND a.account_type='organisation')`,
    args: [capMilli, account, userId, account, actor],
  })
  if (result.rowsAffected !== 1) applicationFailure(403)
  return { userId, capMilli }
}

// The relay owns the transaction when saving the request or delivered answer.
// Standalone reservations and reconciliation still own their own transaction.
async function creditWrite<T>(
  db: Client | Transaction,
  operation: (tx: Transaction) => Promise<T>,
) {
  if ('commit' in db) return operation(db)
  return runLicenceWrite(db, async (tx) => {
    const result = await operation(tx)
    await tx.commit()
    return result
  })
}

// Only the server supplies the approved maximum. No network work inside the lock.
export async function reserveCloudCredits(
  db: Client | Transaction,
  account: string,
  actor: string,
  request: string,
  maximumMilli: number,
  now?: number,
) {
  if (!request || request.length > 128 || !Number.isSafeInteger(maximumMilli) || maximumMilli <= 0)
    applicationFailure(422)
  return creditWrite(db, async (tx) => {
    const at = now ?? Date.now()
    const prior = await tx.execute({
      sql: 'SELECT 1 FROM cloud_credit_use WHERE account_id=? AND request_id=? LIMIT 1',
      args: [account, request],
    })
    if (prior.rows.length) applicationFailure(409)
    const { balance, available, period } = await balances(tx, account, actor, at)
    if (!period) applicationFailure(403)
    if (maximumMilli > balance.availableMilli) applicationFailure(409)
    let left = maximumMilli
    for (const { id, free } of available) {
      const take = Math.min(left, free)
      if (!take) continue
      await tx.execute({
        sql: `INSERT INTO cloud_credit_use (account_id,request_id,source_id,actor_id,period_start,reserved_milli,created_at)
          VALUES (?,?,?,?,?,?,?)`,
        args: [account, request, id, actor, period.start, take, at],
      })
      left -= take
      if (!left) break
    }
    if (left) applicationFailure(409)
    return maximumMilli
  })
}

// Only successful, billable calls enter this list. [] releases a cancelled,
// failed or local-only action. Unknown usage stays on hold for reconciliation.
export async function settleCloudCredits(
  db: Client | Transaction,
  account: string,
  request: string,
  calls: readonly (Usage | null)[],
) {
  return creditWrite(db, async (tx) => {
    const { rows } = await tx.execute({
      sql: `SELECT reserved_milli,charged_milli,source_id FROM cloud_credit_use
        WHERE account_id=? AND request_id=? ORDER BY rowid`,
      args: [account, request],
    })
    if (!rows.length) applicationFailure(404)
    if (rows[0]!.charged_milli !== null)
      return rows.reduce((n, r) => n + Number(r.charged_milli), 0)
    if (calls.includes(null)) return null
    let left = calls.reduce((n, c) => n + cloudMilliCredits(c!), 0)
    if (!Number.isSafeInteger(left)) applicationFailure(422)
    let charged = 0
    const at = Date.now()
    for (const row of rows) {
      const amount = Math.min(left, Number(row.reserved_milli))
      await tx.execute({
        sql: `UPDATE cloud_credit_use SET charged_milli=?,settled_at=?
          WHERE account_id=? AND request_id=? AND source_id=? AND charged_milli IS NULL`,
        args: [amount, at, account, request, row.source_id!],
      })
      charged += amount
      left -= amount
    }
    return charged
  })
}
