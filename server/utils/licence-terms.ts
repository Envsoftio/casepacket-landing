import { randomUUID } from 'node:crypto'
import type { Client, Row, Transaction } from '@libsql/client'
import { applicationFailure } from './application-error.ts'

type Database = Pick<Client | Transaction, 'execute'>

export function endOfAccess(instant: number, months: number) {
  const date = new Date(instant)
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + months)
  const limit = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, limit))
  return date.getTime()
}

const unsuperseded =
  'NOT EXISTS (SELECT 1 FROM licence_term revision WHERE revision.supersedes_id=t.id)'
const current = `t.revoked_at IS NULL AND t.starts_at<=?2 AND t.ends_at>?2 AND ${unsuperseded}`

// Older staff edits always wrote staff_grant, even for paid terms. Follow only
// this account's ancestors. The unique purchase_id belongs to the original row.
const termColumns = `t.*, CASE
  WHEN t.source='staff_grant' AND t.supersedes_id IS NOT NULL AND EXISTS (
    WITH RECURSIVE ancestors(id) AS (
      SELECT t.supersedes_id
      UNION
      SELECT parent.supersedes_id FROM licence_term parent JOIN ancestors ON parent.id=ancestors.id
      WHERE parent.account_id=t.account_id AND parent.supersedes_id IS NOT NULL
    )
    SELECT 1 FROM ancestors JOIN licence_term paid ON paid.id=ancestors.id
      WHERE paid.account_id=t.account_id AND paid.source='purchase'
  ) THEN 'purchase' ELSE t.source END AS effective_source`

function view(row: Row) {
  return {
    id: String(row.id),
    seatQuantity: Number(row.seat_quantity),
    startsAt: Number(row.starts_at),
    endsAt: Number(row.ends_at),
    source: String(row.effective_source),
    reference: String(row.reference),
    reason: String(row.reason),
    revokedAt: row.revoked_at === null ? null : Number(row.revoked_at),
  }
}

export async function currentLicenceTerm(db: Database, accountId: string, now = Date.now()) {
  const {
    rows: [row],
  } = await db.execute({
    sql: `SELECT ${termColumns} FROM licence_term t WHERE t.account_id=?1 AND ${current}
      ORDER BY t.starts_at DESC,t.created_at DESC,t.id DESC LIMIT 1`,
    args: [accountId, now],
  })
  return row ? view(row) : null
}

export async function listLicenceTerms(db: Database, accountId: string) {
  const { rows } = await db.execute({
    sql: `SELECT ${termColumns} FROM licence_term t WHERE t.account_id=? AND ${unsuperseded}
      ORDER BY t.starts_at DESC,t.created_at DESC,t.id DESC LIMIT 50`,
    args: [accountId],
  })
  return rows.map(view)
}

export async function assignedLicenceSeats(db: Database, accountId: string) {
  const {
    rows: [usage],
  } = await db.execute({
    sql: 'SELECT COUNT(*) AS assigned FROM licence_seat_assignment WHERE account_id=? AND ended_at IS NULL',
    args: [accountId],
  })
  return Number(usage?.assigned)
}

export const staffTermPurchaseReason = 'Ended by verified purchase'

export async function staffTermEndedForPurchase(db: Database, accountId: string, startsAt: number) {
  const { rows } = await db.execute({
    sql: `SELECT 1 FROM licence_term t WHERE t.account_id=? AND t.source='staff_grant'
      AND t.ends_at=? AND t.reason=? AND t.revoked_at IS NULL AND ${unsuperseded} LIMIT 1`,
    args: [accountId, startsAt, staffTermPurchaseReason],
  })
  return rows.length > 0
}

export async function preparePurchaseTerm(
  db: Database,
  purchase: { id: string; accountId: string; buyerId: string; quantity: number; paidAt: number },
  endOfTerm: (start: number) => number,
) {
  const { id, accountId, buyerId, quantity, paidAt } = purchase
  const { rows } = await db.execute({
    sql: `SELECT ${termColumns} FROM licence_term t WHERE t.account_id=? AND t.revoked_at IS NULL
      AND t.ends_at>? AND ${unsuperseded} ORDER BY t.starts_at,t.ends_at`,
    args: [accountId, paidAt],
  })
  const assigned = await assignedLicenceSeats(db, accountId)
  let start = paidAt
  let preservedStaffTerm = false
  for (const term of rows) {
    if (Number(term.starts_at) >= endOfTerm(start)) break
    if (Number(term.ends_at) <= start) continue
    if (term.effective_source === 'purchase' || assigned > quantity) {
      start = Number(term.ends_at)
      if (term.effective_source === 'staff_grant') preservedStaffTerm = true
    }
  }
  const end = endOfTerm(start)
  const recordedAt = Date.now()
  if (preservedStaffTerm) {
    await audit(
      db,
      accountId,
      buyerId,
      'licence_purchase.deferred_for_assigned_seats',
      'licence_purchase',
      id,
      { assigned, quantity, startsAt: start },
      recordedAt,
    )
  }
  for (const term of rows) {
    if (
      term.effective_source !== 'staff_grant' ||
      Number(term.starts_at) >= end ||
      Number(term.ends_at) <= start
    )
      continue
    const revoke = Number(term.starts_at) >= start
    const revisionId = randomUUID()
    const endsAt = revoke ? Number(term.ends_at) : start
    await db.execute({
      sql: `INSERT INTO licence_term
        (id,account_id,seat_quantity,starts_at,ends_at,source,reference,reason,created_by_user_id,created_at,supersedes_id,revoked_at,revocation_reason)
        VALUES (?,?,?,?,?,'staff_grant',?,?,?,?,?,?,?)`,
      args: [
        revisionId,
        accountId,
        term.seat_quantity!,
        term.starts_at!,
        endsAt,
        term.reference!,
        staffTermPurchaseReason,
        buyerId,
        recordedAt,
        term.id!,
        revoke ? recordedAt : null,
        revoke ? staffTermPurchaseReason : null,
      ],
    })
    await audit(
      db,
      accountId,
      buyerId,
      revoke ? 'licence_term.revoke' : 'licence_term.revise',
      'licence_term',
      revisionId,
      { previousId: term.id, purchaseId: id, endsAt, reason: staffTermPurchaseReason },
      recordedAt,
    )
  }
  return { start, end }
}

export function verifiedPurchaseTerm(purchaseId: string, capturedAt: number) {
  return {
    sql: `INSERT INTO licence_term
        (id,account_id,seat_quantity,starts_at,ends_at,source,reference,reason,created_by_user_id,created_at,purchase_id)
      SELECT 'purchase:'||id,account_id,quantity,paid_from,paid_through,'purchase',id,'Verified purchase',buyer_id,?1,id
      FROM licence_purchase WHERE id=?2 AND status='paid' AND paid_through>paid_from
      ON CONFLICT(purchase_id) DO NOTHING`,
    args: [capturedAt, purchaseId],
  }
}

async function audit(
  db: Database,
  accountId: string,
  actorId: string,
  eventType: string,
  subjectType: string,
  id: string,
  detail: object,
  now: number,
) {
  await db.execute({
    sql: `INSERT INTO audit_event (id,account_id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at)
      VALUES (?,?,?,?,?,?,?,?)`,
    args: [
      randomUUID(),
      accountId,
      actorId,
      eventType,
      subjectType,
      id,
      JSON.stringify(detail),
      now,
    ],
  })
}

export async function changeLicenceTerm(
  db: Client,
  accountId: string,
  actorId: string,
  input: Record<string, unknown>,
  now = Date.now(),
) {
  const { action, previousId, seatQuantity, startsAt, endsAt, reference, reason } = input
  const revoking = action === 'revoke'
  if (
    !['grant', 'revise', 'revoke'].includes(String(action)) ||
    typeof reason !== 'string' ||
    reason.trim().length < 3 ||
    reason.length > 500 ||
    (action !== 'grant' &&
      (typeof previousId !== 'string' || !previousId || previousId.length > 128))
  )
    applicationFailure(422)
  if (
    !revoking &&
    (typeof seatQuantity !== 'number' ||
      !Number.isInteger(seatQuantity) ||
      seatQuantity < 1 ||
      seatQuantity > 100 ||
      typeof startsAt !== 'number' ||
      !Number.isSafeInteger(startsAt) ||
      startsAt < 0 ||
      typeof endsAt !== 'number' ||
      !Number.isSafeInteger(endsAt) ||
      endsAt <= Math.max(startsAt, now) ||
      endsAt > Date.UTC(2100, 0, 1) ||
      typeof reference !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9 ._/-]{0,79}$/.test(reference))
  )
    applicationFailure(422)
  const tx = await db.transaction('write')
  try {
    const {
      rows: [account],
    } = await tx.execute({
      sql: 'SELECT account_type FROM customer_account WHERE id=?',
      args: [accountId],
    })
    if (!account) applicationFailure(404)
    let previous: Row | undefined
    if (action !== 'grant') {
      const { rows } = await tx.execute({
        sql: `SELECT ${termColumns} FROM licence_term t WHERE t.account_id=? AND t.id=? AND t.revoked_at IS NULL AND ${unsuperseded}`,
        args: [accountId, String(previousId)],
      })
      previous = rows[0]
      if (!previous) applicationFailure(409)
    }
    const personal = account.account_type === 'personal'
    if (personal && !revoking && seatQuantity !== 1) applicationFailure(422)
    // Personal edits change dates only. A purchase may already cover multiple devices.
    const quantity =
      previous && (revoking || personal) ? Number(previous.seat_quantity) : Number(seatQuantity)
    const start = revoking ? Number(previous!.starts_at) : Number(startsAt)
    const end = revoking ? Number(previous!.ends_at) : Number(endsAt)
    if (!revoking) {
      const {
        rows: [collision],
      } = await tx.execute({
        sql: `SELECT 1 FROM licence_term t WHERE t.account_id=? AND t.id!=? AND t.revoked_at IS NULL
          AND t.starts_at<? AND t.ends_at>? AND ${unsuperseded} LIMIT 1`,
        args: [accountId, String(previous?.id ?? ''), end, start],
      })
      if (collision) applicationFailure(409)
      if ((await assignedLicenceSeats(tx, accountId)) > quantity) applicationFailure(409)
    }
    const id = randomUUID()
    await tx.execute({
      sql: `INSERT INTO licence_term
        (id,account_id,seat_quantity,starts_at,ends_at,source,reference,reason,created_by_user_id,created_at,supersedes_id,revoked_at,revocation_reason)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [
        id,
        accountId,
        quantity,
        start,
        end,
        previous?.effective_source ?? 'staff_grant',
        revoking ? String(previous!.reference) : String(reference),
        reason.trim(),
        actorId,
        now,
        previous?.id ?? null,
        revoking ? now : null,
        revoking ? reason.trim() : null,
      ],
    })
    await audit(
      tx,
      accountId,
      actorId,
      `licence_term.${action}`,
      'licence_term',
      id,
      {
        previousId: previous?.id ?? null,
        seatQuantity: quantity,
        startsAt: start,
        endsAt: end,
        reason: reason.trim(),
      },
      now,
    )
    await tx.commit()
    return { id }
  } finally {
    tx.close()
  }
}

export async function endLicenceSeat(db: Database, accountId: string, userId: string, now: number) {
  return db.execute({
    sql: `UPDATE licence_seat_assignment SET ended_at=?,generation=generation+1
      WHERE account_id=? AND user_id=? AND ended_at IS NULL`,
    args: [now, accountId, userId],
  })
}

export async function activeLicenceSeat(db: Database, accountId: string, userId: string) {
  const {
    rows: [row],
  } = await db.execute({
    sql: `SELECT * FROM licence_seat_assignment WHERE account_id=? AND user_id=? AND ended_at IS NULL`,
    args: [accountId, userId],
  })
  return row ? { id: String(row.id), generation: Number(row.generation) } : null
}

// A renewal can pay for fewer seats than are assigned. Only the earliest assignments within
// the paid quantity keep access until an owner or admin removes the extra seats.
export async function seatWithinCapacity(
  db: Database,
  accountId: string,
  assignmentId: string,
  capacity: number,
) {
  const {
    rows: [row],
  } = await db.execute({
    sql: `SELECT COUNT(*) AS ahead FROM licence_seat_assignment s
      JOIN licence_seat_assignment mine ON mine.id=?2 AND mine.account_id=?1
      WHERE s.account_id=?1 AND s.ended_at IS NULL AND s.id<>mine.id
        AND (s.assigned_at<mine.assigned_at OR (s.assigned_at=mine.assigned_at AND s.id<mine.id))`,
    args: [accountId, assignmentId],
  })
  return Number(row?.ahead) < capacity
}

export async function assignLicenceSeat(
  db: Database,
  accountId: string,
  userId: string,
  actorId: string,
  capacity: number,
  now: number,
) {
  const id = randomUUID()
  const result = await db.execute({
    sql: `INSERT INTO licence_seat_assignment (id,account_id,user_id,generation,assigned_at,assigned_by_user_id)
      SELECT ?1,?2,?3,COALESCE((SELECT MAX(generation) FROM licence_seat_assignment WHERE account_id=?2 AND user_id=?3),0)+1,?4,?5
      WHERE EXISTS (SELECT 1 FROM account_membership WHERE account_id=?2 AND user_id=?3)
        AND (SELECT COUNT(*) FROM licence_seat_assignment WHERE account_id=?2 AND ended_at IS NULL) < ?6
        AND NOT EXISTS (SELECT 1 FROM licence_seat_assignment WHERE account_id=?2 AND user_id=?3 AND ended_at IS NULL)`,
    args: [id, accountId, userId, now, actorId, capacity],
  })
  return result.rowsAffected === 1 ? id : null
}

export async function changeOrganisationSeat(
  db: Client,
  accountId: string,
  actorId: string,
  input: Record<string, unknown>,
  now = Date.now(),
) {
  const { action, userId, previousUserId } = input
  if (
    !['assign', 'reassign', 'revoke'].includes(String(action)) ||
    typeof userId !== 'string' ||
    !userId ||
    userId.length > 128 ||
    (action === 'reassign' && (typeof previousUserId !== 'string' || previousUserId === userId))
  )
    applicationFailure(422)
  const tx = await db.transaction('write')
  try {
    const permission = await tx.execute({
      sql: `SELECT 1 FROM account_membership m JOIN customer_account a ON a.id=m.account_id
        WHERE m.account_id=? AND m.user_id=? AND m.role IN ('owner','admin') AND a.account_type='organisation'`,
      args: [accountId, actorId],
    })
    if (!permission.rows.length) applicationFailure(403)
    if (action === 'revoke' || action === 'reassign') {
      const ended = await endLicenceSeat(
        tx,
        accountId,
        action === 'revoke' ? userId : String(previousUserId),
        now,
      )
      if (ended.rowsAffected !== 1) applicationFailure(409)
    }
    if (action !== 'revoke') {
      const term = await currentLicenceTerm(tx, accountId, now)
      if (
        !term ||
        !(await assignLicenceSeat(tx, accountId, userId, actorId, term.seatQuantity, now))
      )
        applicationFailure(409)
    }
    await audit(
      tx,
      accountId,
      actorId,
      `licence_seat.${action}`,
      'user',
      userId,
      { previousUserId: action === 'reassign' ? previousUserId : null },
      now,
    )
    await tx.commit()
    return { updated: true }
  } finally {
    tx.close()
  }
}

export async function readLicenceSeats(
  db: Database,
  accountId: string,
  userId: string,
  canManage: boolean,
) {
  // Rank before restricting the roster to the viewer. Match seatWithinCapacity,
  // including its tie-break for assignments created in the same millisecond.
  const { rows } = await db.execute({
    sql: `WITH assignments AS (
        SELECT user_id,assigned_at,ROW_NUMBER() OVER (ORDER BY assigned_at,id) AS position
        FROM licence_seat_assignment WHERE account_id=?1 AND ended_at IS NULL
      )
      SELECT m.user_id,u.name,CASE WHEN ?2 THEN u.email END AS email,m.role,s.position,s.assigned_at
      FROM account_membership m JOIN user u ON u.id=m.user_id
      LEFT JOIN assignments s ON s.user_id=m.user_id
      WHERE m.account_id=?1 AND (?2 OR m.user_id=?3) ORDER BY u.name,m.user_id`,
    args: [accountId, Number(canManage), userId],
  })
  return rows.map((row) => ({
    userId: String(row.user_id),
    name: String(row.name),
    role: String(row.role),
    email: row.email === null ? null : String(row.email),
    position: row.position === null ? null : Number(row.position),
    assignedAt: row.assigned_at === null ? null : Number(row.assigned_at),
  }))
}
