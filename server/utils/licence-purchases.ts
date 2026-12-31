import { randomUUID } from 'node:crypto'
import type { Client, Row } from '@libsql/client'
import {
  cloudPasses,
  isCloudPass,
  maximumAccessMonths,
  passPrice,
} from '../../shared/utils/prepaid-pricing.ts'
import { applicationFailure } from './application-error.ts'
import { cloudCreditPacks, cloudPassEnd, recordCloudGrant, topUpLifetime } from './cloud-credits.ts'
import { runLicenceWrite } from './licence-write.ts'
import {
  adjustmentCurrent,
  captureAdjustment,
  reserveAdjustment,
  type AdjustmentQuote,
} from './licence-adjustments.ts'
import { eligibleCouponOffer, normalizeCouponCode } from './coupon-offers.ts'
import { prepaidDiscountForTerm } from './prepaid-discounts.ts'
import { endOfAccess, preparePurchaseTerm, verifiedPurchaseTerm } from './licence-terms.ts'
import {
  checkoutEnabled,
  checkoutMode,
  checkPaymentMode,
  paymentReference,
  minimumLinkWindow,
  createPaymentLink,
  findPaymentLink,
  getPaymentLink,
  verifyPaymentWebhook,
  type PaymentLink,
} from './razorpay-payment-links.ts'

export const maxDeviceQuantity = 100
const linkLifetime = 30 * 60 * 1000

function purchaseTotal(row: Row) {
  return row.total_amount == null
    ? Number(row.quantity) * Number(row.unit_price)
    : Number(row.total_amount)
}

export function purchaseView(row: Row | undefined) {
  if (!row) return null
  return {
    id: String(row.id),
    planName: String(row.plan_name),
    quantity: Number(row.quantity),
    total: purchaseTotal(row),
    accessMonths: Number(row.access_months),
    discountPercent: Number(row.discount_percent),
    couponCode: row.coupon_code as string | null,
    couponDiscount: Number(row.coupon_discount),
    status: row.status as 'pending' | 'paid' | 'expired',
    paidThrough: row.paid_through == null ? null : Number(row.paid_through),
  }
}

async function pendingPurchase(db: Client, accountId: string, topUp = false) {
  const { rows } = await db.execute({
    sql: topUp
      ? "SELECT * FROM cloud_credit_purchase WHERE account_id=? AND status='pending'"
      : "SELECT * FROM licence_purchase WHERE account_id = ? AND status = 'pending'",
    args: [accountId],
  })
  if (topUp || rows[0]) return rows[0]
  return (
    await db.execute({
      sql: "SELECT * FROM licence_adjustment WHERE account_id=? AND status='pending'",
      args: [accountId],
    })
  ).rows[0]
}

function topUpView(row: Row | undefined) {
  if (!row) return null
  return {
    credits: Number(row.pack_credits),
    total: Number(row.total_amount),
    expiresAt: row.paid_at == null ? null : Number(row.paid_at) + topUpLifetime,
  }
}

export async function accountPurchases(db: Client, accountId: string) {
  const [paid, pending, paidPack, pendingPack, adjustments] = await db.batch(
    [
      {
        sql: `SELECT * FROM licence_purchase WHERE account_id = ? AND status = 'paid'
        ORDER BY paid_through DESC LIMIT 1`,
        args: [accountId],
      },
      {
        sql: "SELECT * FROM licence_purchase WHERE account_id = ? AND status = 'pending'",
        args: [accountId],
      },
      {
        sql: "SELECT * FROM cloud_credit_purchase WHERE account_id=? AND status='paid' ORDER BY paid_at DESC LIMIT 1",
        args: [accountId],
      },
      {
        sql: "SELECT * FROM cloud_credit_purchase WHERE account_id=? AND status='pending'",
        args: [accountId],
      },
      {
        sql: "SELECT id,status,change_quote FROM licence_adjustment WHERE account_id=? AND status!='expired' ORDER BY rowid DESC LIMIT 1",
        args: [accountId],
      },
    ],
    'read',
  )
  const adjustment = adjustments?.rows[0]
  return {
    adjustment: adjustment
      ? {
          id: String(adjustment.id),
          status: String(adjustment.status),
          quote: JSON.parse(String(adjustment.change_quote)) as AdjustmentQuote,
        }
      : null,
    lastPayment: purchaseView(paid?.rows[0]),
    pendingPurchase: purchaseView(pending?.rows[0]),
    lastTopUp: topUpView(paidPack?.rows[0]),
    pendingTopUp: topUpView(pendingPack?.rows[0]),
  }
}

async function pricePurchase(
  db: Pick<Client, 'execute'>,
  accountId: string,
  buyerId: string,
  input: Record<string, unknown>,
  now: number,
) {
  const { planId, revision, quantity, accessMonths = 1 } = input
  if (
    typeof planId !== 'string' ||
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision) ||
    typeof quantity !== 'number' ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > maxDeviceQuantity ||
    typeof accessMonths !== 'number' ||
    !Number.isInteger(accessMonths) ||
    accessMonths < 1 ||
    accessMonths > maximumAccessMonths
  )
    applicationFailure(422)

  const { rows } = await db.execute({
    sql: `SELECT p.name, p.monthly_device_price, p.cloud_pass, a.account_type, ${prepaidDiscountForTerm} AS discount_percent
      FROM customer_account a
      JOIN licence_plan p ON p.account_type = a.account_type
      JOIN account_membership m ON m.account_id = a.id
      WHERE a.id = ? AND m.user_id = ? AND m.role IN ('owner', 'billing_manager')
        AND p.id = ? AND p.revision = ? AND p.status = 'published' AND p.monthly_device_price >= 100
        AND ? >= p.minimum_devices AND (a.account_type = 'organisation' OR ? = p.minimum_devices)
        AND NOT EXISTS (SELECT 1 FROM licence_adjustment WHERE account_id=a.id AND status IN ('pending','review'))
        AND NOT EXISTS (SELECT 1 FROM licence_purchase
          WHERE account_id = a.id AND status = 'pending')`,
    args: [accessMonths, accountId, buyerId, planId, revision, quantity, quantity],
  })
  const plan = rows[0]
  if (!plan) applicationFailure(409)
  const unitPrice = Number(plan.monthly_device_price)
  const units = plan.account_type === 'personal' ? 1 : quantity
  const pass = plan.cloud_pass
  if (pass !== null && !isCloudPass(pass)) applicationFailure(409)
  const automatic = passPrice(unitPrice, units, accessMonths, Number(plan.discount_percent), pass)
  const increment = pass ? cloudPasses[pass].increment * units * accessMonths : 0

  const code = input.couponCode == null ? null : normalizeCouponCode(input.couponCode)
  if (input.couponCode != null && !code) applicationFailure(422)
  const offer = code
    ? await eligibleCouponOffer(
        db,
        code,
        accountId,
        String(plan.account_type),
        planId,
        accessMonths,
        now,
      )
    : null
  if (code && !offer) applicationFailure(422)

  const couponDiscount = Math.min(offer?.discountAmount ?? 0, automatic.subtotal - increment - 100)
  const couponWins = offer !== null && couponDiscount > automatic.savings
  const quote = {
    ...automatic,
    total: couponWins ? automatic.subtotal - couponDiscount : automatic.total,
    couponCode: couponWins ? offer.code : null,
    couponDiscount: couponWins ? couponDiscount : 0,
  }
  return {
    planId,
    revision,
    quantity,
    accessMonths,
    planName: String(plan.name),
    pass,
    unitPrice,
    quote,
    appliedOffer: couponWins ? offer : null,
  }
}

export async function quoteCouponPurchase(
  db: Client,
  accountId: string,
  buyerId: string,
  input: Record<string, unknown>,
) {
  const code = normalizeCouponCode(input.couponCode)
  if (!code) applicationFailure(422)
  await reconcileExpiredCouponPurchases(db, code)
  return (await pricePurchase(db, accountId, buyerId, input, Date.now())).quote
}

export async function reservePurchase(
  db: Client,
  accountId: string,
  buyerId: string,
  input: Record<string, unknown>,
) {
  // Resolve and consume the offer in one write transaction with the purchase.
  const tx = await db.transaction('write')
  try {
    const now = Date.now()
    const {
      planId,
      revision,
      quantity,
      accessMonths,
      planName,
      unitPrice,
      quote,
      appliedOffer,
      pass,
    } = await pricePurchase(tx, accountId, buyerId, input, now)
    if (
      (input.couponCode != null && (!appliedOffer || input.quotedTotal !== quote.total)) ||
      (input.quotedTotal !== undefined && input.quotedTotal !== quote.total)
    )
      applicationFailure(409)

    const { rows } = await tx.execute({
      sql: `INSERT INTO licence_purchase
        (id, account_id, buyer_id, plan_id, plan_revision, plan_name, unit_price, quantity, total_amount,
          access_months, discount_percent, coupon_offer_id, coupon_offer_revision, coupon_code, coupon_discount,
          cloud_pass, monthly_cloud_credits, status, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?) RETURNING *`,
      args: [
        paymentReference(),
        accountId,
        buyerId,
        planId,
        revision,
        planName,
        unitPrice,
        quantity,
        quote.total,
        accessMonths,
        appliedOffer ? 0 : quote.discountPercent,
        appliedOffer?.id ?? null,
        appliedOffer?.revision ?? null,
        quote.couponCode,
        quote.couponDiscount,
        pass,
        pass ? cloudPasses[pass].credits : 0,
        now,
        now + linkLifetime,
      ],
    })
    await tx.commit()
    return rows[0]!
  } finally {
    tx.close()
  }
}

async function reserveTopUp(
  db: Client,
  account: string,
  buyer: string,
  input: Record<string, unknown>,
) {
  const pack = cloudCreditPacks.find((p) => p.credits === input.packCredits)
  if (!pack || input.couponCode != null || input.quantity != null) applicationFailure(422)
  if (input.quotedTotal !== pack.paise) applicationFailure(409)
  return runLicenceWrite(db, async (tx) => {
    const now = Date.now()
    const end = await cloudPassEnd(tx, account, now)
    if (!end) applicationFailure(403)
    const expires = Math.min(now + linkLifetime, end)
    if (expires <= now + minimumLinkWindow) applicationFailure(409)
    const {
      rows: [row],
    } = await tx.execute({
      sql: `INSERT INTO cloud_credit_purchase
        (id,account_id,buyer_id,total_amount,pack_credits,status,created_at,expires_at)
        SELECT ?,account_id,user_id,?,?,'pending',?,? FROM account_membership
        WHERE account_id=? AND user_id=? AND role IN ('owner','billing_manager')
        ON CONFLICT DO NOTHING RETURNING *`,
      args: [paymentReference(), pack.paise, pack.credits, now, expires, account, buyer],
    })
    if (!row) applicationFailure(409)
    await tx.commit()
    return row
  })
}

async function captureTopUp(
  db: Client,
  row: Row,
  linkId: string,
  paymentId: string,
  paidAt: number,
) {
  return runLicenceWrite(db, async (tx) => {
    const updated = await tx.execute({
      sql: `UPDATE cloud_credit_purchase SET status='paid',link_id=?,payment_id=?,paid_at=?
        WHERE id=? AND status='pending' AND (link_id IS NULL OR link_id=?)`,
      args: [linkId, paymentId, paidAt, row.id!, linkId],
    })
    if (!updated.rowsAffected) return
    const paise = Number(row.total_amount)
    if (!cloudCreditPacks.some((p) => p.credits === row.pack_credits && p.paise === paise))
      applicationFailure(409)
    await recordCloudGrant(tx, String(row.account_id), { kind: 'topup', paymentId, paise, paidAt })
    await tx.execute({
      sql: `INSERT INTO audit_event (id,account_id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at)
        VALUES (?,?,?,'cloud_credit_purchase.paid','cloud_credit_purchase',?,?,?)`,
      args: [
        randomUUID(),
        row.account_id!,
        row.buyer_id!,
        row.id!,
        JSON.stringify({ total: paise, currency: 'INR', credits: row.pack_credits }),
        Date.now(),
      ],
    })
    await tx.commit()
  })
}

function purchaseTable(row: Row) {
  if (row.change_quote != null) return 'licence_adjustment'
  return row.pack_credits == null ? 'licence_purchase' : 'cloud_credit_purchase'
}

async function reconcileLink(db: Client, row: Row, link: PaymentLink) {
  const id = String(row.id)
  const total = purchaseTotal(row)
  if (
    link.reference_id !== id ||
    !/^plink_[a-zA-Z0-9]+$/.test(link.id) ||
    (row.link_id && row.link_id !== link.id) ||
    link.currency !== 'INR' ||
    link.amount !== total
  )
    applicationFailure(503)

  if (link.status === 'paid') {
    const payment = link.payments?.find(
      (entry) =>
        entry.status === 'captured' &&
        entry.amount === total &&
        /^pay_[a-zA-Z0-9]+$/.test(entry.payment_id),
    )
    if (
      link.amount_paid !== total ||
      !payment ||
      !Number.isSafeInteger(payment.created_at) ||
      payment.created_at < Math.floor(Number(row.created_at) / 1000)
    )
      applicationFailure(503)
    const paidFrom = Math.max(payment.created_at * 1000, Number(row.created_at))
    if (paidFrom > Date.now() + 60_000) applicationFailure(503)
    if (row.change_quote != null) {
      await captureAdjustment(db, row, link.id, payment.payment_id, paidFrom)
      return null
    }
    if (row.pack_credits != null) {
      await captureTopUp(db, row, link.id, payment.payment_id, paidFrom)
      return null
    }
    // A staff grant may have been made while the payment link was open.
    const tx = await db.transaction('write')
    try {
      const {
        rows: [pending],
      } = await tx.execute({
        sql: "SELECT link_id FROM licence_purchase WHERE id=? AND status='pending'",
        args: [id],
      })
      if (!pending) return null
      if (pending.link_id && pending.link_id !== link.id) applicationFailure(503)
      const months = Number(row.access_months)
      const { start, end } = await preparePurchaseTerm(
        tx,
        {
          id,
          accountId: String(row.account_id),
          buyerId: String(row.buyer_id),
          quantity: Number(row.quantity),
          paidAt: paidFrom,
        },
        (start) => endOfAccess(start, months),
      )
      await tx.execute({
        sql: `UPDATE licence_purchase SET status = 'paid', link_id = ?, payment_id = ?, paid_from = ?, paid_through = ?
          WHERE id = ? AND status = 'pending'`,
        args: [link.id, payment.payment_id, start, end, id],
      })
      await tx.execute({
        sql: `INSERT INTO audit_event (id, account_id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
          SELECT ?, ?, ?, 'licence_purchase.paid', 'licence_purchase', ?, ?, ? WHERE changes() = 1`,
        args: [
          randomUUID(),
          row.account_id!,
          row.buyer_id!,
          id,
          JSON.stringify({
            total,
            currency: 'INR',
            quantity: row.quantity,
            accessMonths: row.access_months,
            discountPercent: row.discount_percent,
            couponCode: row.coupon_code,
            couponDiscount: row.coupon_discount,
          }),
          Date.now(),
        ],
      })
      await tx.execute(verifiedPurchaseTerm(id, paidFrom))
      await tx.commit()
    } finally {
      tx.close()
    }
    return null
  }
  if (link.status === 'expired' || link.status === 'cancelled') {
    if (link.amount_paid !== 0) applicationFailure(503)
    await expirePurchase(db, row)
    return null
  }
  if (link.status !== 'created' || link.amount_paid !== 0) applicationFailure(503)
  if (
    (row.pack_credits != null || row.change_quote != null) &&
    Number(row.expires_at) <= Date.now()
  )
    return null
  if (!/^https:\/\/(rzp\.io|razorpay\.com)\//.test(link.short_url)) applicationFailure(503)
  await db.execute({
    sql: `UPDATE ${purchaseTable(row)} SET link_id = ? WHERE id = ? AND status = 'pending' AND link_id IS NULL`,
    args: [link.id, id],
  })
  return link.short_url
}

async function expirePurchase(db: Client, row: Row) {
  await db.execute({
    sql: `UPDATE ${purchaseTable(row)} SET status = 'expired' WHERE id = ? AND status = 'pending'`,
    args: [row.id!],
  })
}

async function checkPurchase(db: Client, row: Row, allowCreate: boolean, portalOrigin?: string) {
  const id = String(row.id)
  checkPaymentMode(id)
  const expiresAt = Number(row.expires_at)
  if (
    allowCreate &&
    row.change_quote != null &&
    expiresAt > Date.now() &&
    !(await adjustmentCurrent(
      db,
      String(row.account_id),
      JSON.parse(String(row.change_quote)),
      Date.now(),
    ))
  )
    applicationFailure(409)
  if (
    allowCreate &&
    row.pack_credits != null &&
    !(await cloudPassEnd(db, String(row.account_id), Date.now()))
  )
    applicationFailure(403)
  const link = row.link_id ? await getPaymentLink(String(row.link_id)) : await findPaymentLink(id)
  if (link) {
    // The list endpoint can omit captured payment details.
    const detail = link.status === 'paid' && !row.link_id ? await getPaymentLink(link.id) : link
    if (detail.id !== link.id) applicationFailure(503)
    return reconcileLink(db, row, detail)
  }

  if (expiresAt <= Date.now()) {
    // Give the provider lookup time to become consistent after an interrupted create.
    if (expiresAt + 60_000 <= Date.now()) await expirePurchase(db, row)
    return null
  }
  if (!allowCreate || expiresAt <= Date.now() + minimumLinkWindow) return null
  const created = await createPaymentLink(
    id,
    purchaseTotal(row),
    expiresAt,
    String(row.account_id),
    row.change_quote != null
      ? { change: true }
      : row.pack_credits == null
        ? Number(row.access_months)
        : { credits: Number(row.pack_credits) },
    portalOrigin,
  ).catch(async () => {
    const existing = await findPaymentLink(id)
    if (!existing) applicationFailure(503)
    return getPaymentLink(existing.id)
  })
  return reconcileLink(db, row, created)
}

async function reconcileExpiredCouponPurchases(db: Client, code: string) {
  if (!checkoutEnabled()) return
  const { rows } = await db.execute({
    sql: `SELECT p.* FROM licence_purchase p JOIN coupon_offer o ON o.id = p.coupon_offer_id
      WHERE o.code = ? AND o.status = 'published' AND o.redemption_limit IS NOT NULL
        AND p.status = 'pending' AND p.expires_at <= ?
        AND o.redemption_limit <= (
          SELECT count(*) FROM licence_purchase WHERE coupon_offer_id = o.id AND status IN ('pending', 'paid')
        )
      ORDER BY p.expires_at LIMIT 3`,
    args: [code, Date.now() - 60_000],
  })
  // A reservation stays in place when the provider cannot confirm its outcome.
  await Promise.allSettled(rows.map((row) => checkPurchase(db, row, false)))
}

export async function checkoutPurchase(
  db: Client,
  accountId: string,
  buyerId: string,
  input: Record<string, unknown>,
  portalOrigin?: string,
) {
  const mode = checkoutMode()
  if (!mode || (input.action !== 'check' && !checkoutEnabled())) applicationFailure(503)
  // A stale test page must never open a real payment link after a deployment.
  if (mode === 'live' && input.action !== 'check' && input.checkoutMode !== mode)
    applicationFailure(409)
  if (input.action === 'topup') {
    const row = await reserveTopUp(db, accountId, buyerId, input)
    return { checkoutUrl: await checkPurchase(db, row, true, portalOrigin) }
  }
  if (input.action === 'change') {
    const row = await reserveAdjustment(db, accountId, buyerId, input)
    return { checkoutUrl: await checkPurchase(db, row, true, portalOrigin) }
  }
  const pending = await pendingPurchase(
    db,
    accountId,
    (input.action === 'check' || input.action === 'resume') && input.topUp === true,
  )
  if (input.action === 'check' || input.action === 'resume') {
    const checkoutUrl = pending
      ? await checkPurchase(db, pending, input.action === 'resume', portalOrigin)
      : null
    return { checkoutUrl }
  }
  if (input.action !== 'purchase') applicationFailure(422)
  if (pending) applicationFailure(409)
  const code = normalizeCouponCode(input.couponCode)
  if (code) await reconcileExpiredCouponPurchases(db, code)
  const row = await reservePurchase(db, accountId, buyerId, input)
  return { checkoutUrl: await checkPurchase(db, row, true, portalOrigin) }
}

export async function handlePaymentWebhook(
  db: Client,
  bytes: Buffer,
  signature: string | undefined,
) {
  if (!verifyPaymentWebhook(bytes, signature)) applicationFailure(403)
  let payload
  try {
    payload = JSON.parse(bytes.toString('utf8'))
  } catch {
    applicationFailure(400)
  }
  if (payload?.event === 'payment_link.paid') {
    const link = payload.payload?.payment_link?.entity
    if (typeof link?.reference_id !== 'string' || typeof link.id !== 'string')
      applicationFailure(422)
    await reconcilePaymentWebhook(db, link.reference_id, link.id)
  }
  return { received: true }
}

export async function reconcilePaymentWebhook(db: Client, reference: string, linkId: string) {
  if (!/^plink_[a-zA-Z0-9]+$/.test(linkId)) applicationFailure(422)
  const { rows } = await db.execute({
    sql: "SELECT * FROM licence_purchase WHERE id = ? AND status = 'pending'",
    args: [reference],
  })
  const row =
    rows[0] ??
    (
      await db.execute({
        sql: "SELECT * FROM licence_adjustment WHERE id=? AND status='pending'",
        args: [reference],
      })
    ).rows[0] ??
    (
      await db.execute({
        sql: "SELECT * FROM cloud_credit_purchase WHERE id=? AND status='pending'",
        args: [reference],
      })
    ).rows[0]
  if (row) {
    checkPaymentMode(reference)
    if (row.link_id && row.link_id !== linkId) applicationFailure(503)
    const link = await getPaymentLink(linkId)
    if (link.id !== linkId || link.status !== 'paid') applicationFailure(503)
    await reconcileLink(db, row, link)
  }
}
