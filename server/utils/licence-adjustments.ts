import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { Client, Row } from '@libsql/client'
import {
  cloudPasses,
  isCloudPass,
  passPrice,
  type CloudPass,
} from '../../shared/utils/prepaid-pricing.ts'
import { applicationFailure } from './application-error.ts'
import { paidPeriod } from './cloud-credits.ts'
import { currentLicenceTerm } from './licence-terms.ts'
import { runLicenceWrite } from './licence-write.ts'
import { minimumLinkWindow, paymentReference } from './razorpay-payment-links.ts'

type Reader = Pick<Client, 'execute'>
const upgrades: Partial<Record<CloudPass, CloudPass[]>> = {
  junior: ['junior-plus'],
  solo: ['solo-plus', 'solo-pro'],
  'solo-plus': ['solo-pro'],
  chamber: ['chamber-plus'],
}

async function publishedUpgrades(db: Reader, pass: CloudPass, seats: number) {
  const targets = upgrades[pass]
  if (!targets) return []
  const { rows } = await db.execute({
    sql: "SELECT cloud_pass FROM licence_plan WHERE status='published' AND minimum_devices<=? AND account_type=?",
    args: [seats, pass.startsWith('chamber') ? 'organisation' : 'personal'],
  })
  return targets.filter((target) => rows.some((plan) => plan.cloud_pass === target))
}

export async function changeOptions(db: Reader, account: string, now: number) {
  const term = await currentLicenceTerm(db, account, now)
  if (term?.source !== 'purchase') return null
  const period = await paidPeriod(db, account, term.id, now)
  if (!period || !isCloudPass(period.pass) || term.seatQuantity !== period.seats) return null
  return {
    pass: period.pass,
    upgrades: await publishedUpgrades(db, period.pass, period.seats),
    maxAdded: period.pass.startsWith('chamber') ? 100 - period.seats : 0,
  }
}

// Round once at the paise or thousandth-of-a-credit boundary. Products of an
// annual price and milliseconds can exceed JS safe integer precision.
function prorate(amount: number, remaining: number, duration: number, units = 1) {
  const denominator = BigInt(duration) * BigInt(units)
  return Number((BigInt(amount) * BigInt(remaining) + denominator / 2n) / denominator)
}

export async function quoteAdjustment(
  db: Reader,
  account: string,
  input: Record<string, unknown>,
  at = Date.now(),
) {
  const { targetPass = null, addSeats = 0 } = input
  if (
    typeof addSeats !== 'number' ||
    !Number.isInteger(addSeats) ||
    addSeats < 0 ||
    addSeats > 99 ||
    (addSeats > 0 ? targetPass !== null : !isCloudPass(targetPass)) ||
    input.couponCode != null
  )
    applicationFailure(422)
  const current = await currentLicenceTerm(db, account, at)
  if (current?.source !== 'purchase') applicationFailure(409)
  const terms = [current]
  if (addSeats) {
    // Seats added to an early renewal start with that future term at its own rate.
    const { rows } = await db.execute({
      sql: `SELECT id,starts_at,ends_at,seat_quantity FROM licence_term t WHERE account_id=? AND starts_at>=?
        AND source='purchase' AND revoked_at IS NULL AND NOT EXISTS
        (SELECT 1 FROM licence_term r WHERE r.supersedes_id=t.id) ORDER BY starts_at`,
      args: [account, current.endsAt],
    })
    for (const t of rows)
      terms.push({
        ...current,
        id: String(t.id),
        startsAt: Number(t.starts_at),
        endsAt: Number(t.ends_at),
        seatQuantity: Number(t.seat_quantity),
      })
  }
  const lines = []
  let expiresAt = at + 30 * 60_000
  for (const term of terms) {
    const from = Math.max(at, term.startsAt)
    const period = await paidPeriod(db, account, term.id, from)
    if (
      !period ||
      !isCloudPass(period.pass) ||
      !isCloudPass(period.p.cloud_pass) ||
      period.seats !== term.seatQuantity ||
      period.seats + addSeats > 100
    )
      applicationFailure(409)
    const { p, pass, credits, seats, month, start, end, firstMilli } = period
    const firm = pass.startsWith('chamber')
    if (
      addSeats
        ? !firm
        : !isCloudPass(targetPass) ||
          !(await publishedUpgrades(db, pass, seats)).includes(targetPass)
    )
      applicationFailure(422)
    const next = isCloudPass(targetPass) ? targetPass : pass
    const months = Number(p.access_months)
    const until = Number(p.paid_through)
    const anchor = Number(p.paid_from)
    if (term.endsAt < until || term.startsAt > anchor) applicationFailure(409)
    expiresAt = Math.min(expiresAt, end)
    const units = firm ? seats : 1
    const originalUnits = Number(p.quantity)
    const currentRate = cloudPasses[pass]
    const nextRate = cloudPasses[next]
    const increment = nextRate.increment - currentRate.increment
    const fullTerm =
      Number(p.total_amount) +
      (currentRate.increment - cloudPasses[period.p.cloud_pass].increment) * months * originalUnits
    const amount = addSeats
      ? prorate(fullTerm * addSeats, until - from, until - anchor, originalUnits)
      : increment * units * (months - month + 1)
    const addedMilli = addSeats
      ? prorate(credits * 1000 * addSeats, end - from, end - start)
      : (nextRate.credits - credits) * 1000 * units
    const renewal = passPrice(
      nextRate.monthly,
      units + addSeats,
      months,
      Number(p.discount_percent),
      next,
    ).total
    lines.push({
      termId: term.id,
      purchaseId: String(p.id),
      from,
      until,
      periodStart: start,
      resetAt: end,
      pass: next,
      seats: seats + addSeats,
      credits: addSeats ? credits : nextRate.credits,
      firstMilli: (firstMilli ?? credits * 1000 * units) + addedMilli,
      addedMilli,
      amount,
      renewal,
      months,
    })
  }
  const total = lines.reduce((sum, line) => sum + line.amount, 0)
  if (total < 100 || !Number.isSafeInteger(total)) applicationFailure(409)
  return { at, expiresAt, addSeats, targetPass, lines, total }
}
export type AdjustmentQuote = Awaited<ReturnType<typeof quoteAdjustment>>

export async function reserveAdjustment(
  db: Client,
  account: string,
  buyer: string,
  input: Record<string, unknown>,
) {
  const quote = input.change as AdjustmentQuote | undefined
  if (!quote || !Number.isSafeInteger(quote.at) || input.couponCode != null) applicationFailure(422)
  return runLicenceWrite(db, async (tx) => {
    const now = Date.now()
    if (quote.at > now || now - quote.at > 5 * 60_000) applicationFailure(409)
    const fresh = await quoteAdjustment(tx, account, quote, quote.at)
    if (!isDeepStrictEqual(fresh, quote) || fresh.expiresAt <= now + minimumLinkWindow)
      applicationFailure(409)
    const {
      rows: [row],
    } = await tx.execute({
      sql: `INSERT INTO licence_adjustment (id,account_id,buyer_id,change_quote,total_amount,status,created_at,expires_at)
        SELECT ?,account_id,user_id,?,?,'pending',?,? FROM account_membership
        WHERE account_id=? AND user_id=? AND role IN ('owner','billing_manager')
        AND NOT EXISTS (SELECT 1 FROM licence_purchase WHERE account_id=? AND status='pending')
        ON CONFLICT DO NOTHING RETURNING *`,
      args: [
        paymentReference(),
        JSON.stringify(fresh),
        fresh.total,
        now,
        fresh.expiresAt,
        account,
        buyer,
        account,
      ],
    })
    if (!row) applicationFailure(409)
    await tx.commit()
    return row
  })
}

export async function adjustmentCurrent(
  db: Reader,
  account: string,
  quote: AdjustmentQuote,
  at: number,
) {
  if (at >= quote.expiresAt) return false
  for (const line of quote.lines) {
    const term = await currentLicenceTerm(db, account, Math.max(line.from, at))
    if (term?.id !== line.termId) return false
  }
  return true
}

export async function captureAdjustment(
  db: Client,
  row: Row,
  link: string,
  payment: string,
  paidAt: number,
) {
  const quote: AdjustmentQuote = JSON.parse(String(row.change_quote))
  return runLicenceWrite(db, async (tx) => {
    const account = String(row.account_id)
    const buyer = String(row.buyer_id)
    const id = String(row.id)
    const review = !(await adjustmentCurrent(tx, account, quote, paidAt))
    const status = review ? 'review' : 'paid'
    const result = await tx.execute({
      sql: `UPDATE licence_adjustment SET status=?,link_id=?,payment_id=?,paid_at=?
        WHERE id=? AND status='pending' AND (link_id IS NULL OR link_id=?)`,
      args: [status, link, payment, paidAt, id, link],
    })
    if (!result.rowsAffected) return
    if (!review)
      for (const line of quote.lines) {
        // Preserve the original purchase, date anchor and all seat assignments.
        await tx.execute({
          sql: `INSERT INTO licence_term
          (id,account_id,seat_quantity,starts_at,ends_at,source,reference,reason,created_by_user_id,created_at,supersedes_id)
          SELECT ?,account_id,?,starts_at,ends_at,'purchase',?,'Verified paid change',?,?,id
          FROM licence_term WHERE account_id=? AND id=?`,
          args: [randomUUID(), line.seats, id, buyer, Date.now(), account, line.termId],
        })
      }
    await tx.execute({
      sql: `INSERT INTO audit_event(id,account_id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at)
        VALUES(?,?,?,?,'licence_adjustment',?,?,?)`,
      args: [
        randomUUID(),
        account,
        buyer,
        'licence_adjustment.' + status,
        id,
        JSON.stringify({
          total: quote.total,
          currency: 'INR',
          addSeats: quote.addSeats,
          targetPass: quote.targetPass,
        }),
        Date.now(),
      ],
    })
    await tx.commit()
  })
}
