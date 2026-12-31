import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { portalBaseUrl } from '../../lib/portal-origins.ts'
import { accessMonthsLabel } from '../../shared/utils/prepaid-pricing.ts'
import { applicationFailure } from './application-error.ts'

export interface PaymentLink {
  id: string
  reference_id: string
  amount: number
  amount_paid: number
  currency: string
  status: string
  short_url: string
  payments: { payment_id: string; status: string; amount: number; created_at: number }[] | null
}

// Razorpay requires 15 minutes at creation. Leave time for the lookup and transport.
export const minimumLinkWindow = 16 * 60_000

export function checkoutMode(): 'test' | 'live' | null {
  const {
    RAZORPAY_MODE = 'test',
    RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET,
    NODE_ENV,
    CONTEXT,
    BETTER_AUTH_URL,
  } = process.env
  if (!RAZORPAY_KEY_SECRET?.trim() || !RAZORPAY_WEBHOOK_SECRET?.trim() || !RAZORPAY_KEY_ID)
    return null
  const production = NODE_ENV === 'production' && (!CONTEXT || CONTEXT === 'production')
  if (RAZORPAY_MODE === 'test' && /^rzp_test_[a-zA-Z0-9]+$/.test(RAZORPAY_KEY_ID))
    return production || CONTEXT === 'production' ? null : 'test'
  if (!production || RAZORPAY_MODE !== 'live' || !/^rzp_live_[a-zA-Z0-9]+$/.test(RAZORPAY_KEY_ID))
    return null
  const portal = BETTER_AUTH_URL && URL.parse(BETTER_AUTH_URL)
  return portal && portal.protocol === 'https:' && !portal.username && !portal.password
    ? 'live'
    : null
}

export function checkoutEnabled() {
  return checkoutMode() !== null && process.env.RAZORPAY_CHECKOUT_PAUSED !== 'true'
}

// Existing test orders use bare UUIDs. Keep live references within Razorpay's 40-character limit.
export function paymentReference() {
  return (checkoutMode() === 'live' ? 'L_' : '') + randomUUID()
}

export function checkPaymentMode(reference: string) {
  const mode = checkoutMode()
  if (!mode || reference.startsWith('L_') !== (mode === 'live')) applicationFailure(409)
}

async function request<T>(path: string, body?: object): Promise<T> {
  if (!checkoutMode() || (body && !checkoutEnabled())) applicationFailure(503)
  try {
    const authorization = Buffer.from(
      `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`,
    ).toString('base64')
    const response = await fetch(`https://api.razorpay.com/v1/payment_links${path}`, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      headers: { Authorization: `Basic ${authorization}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8000),
    })
    if (response.ok) return (await response.json()) as T
  } catch {
    // Preserve the stored attempt so the next request can recover the same link.
  }
  applicationFailure(503)
}

export function getPaymentLink(id: string) {
  return request<PaymentLink>(`/${encodeURIComponent(id)}`)
}

export async function findPaymentLink(reference: string) {
  const results = await request<{ payment_links: PaymentLink[] }>(
    `?reference_id=${encodeURIComponent(reference)}`,
  )
  if (!Array.isArray(results.payment_links)) applicationFailure(503)
  return results.payment_links.find((link) => link.reference_id === reference)
}

export function createPaymentLink(
  reference: string,
  amount: number,
  expiresAt: number,
  accountId: string,
  purchase: number | { credits: number } | { change: true },
  portalOrigin = new URL(portalBaseUrl()).origin,
) {
  if (checkoutMode() === 'live' && portalOrigin !== new URL(portalBaseUrl()).origin)
    applicationFailure(403)
  return request<PaymentLink>('', {
    amount,
    currency: 'INR',
    accept_partial: false,
    reference_id: reference,
    expire_by: Math.floor(expiresAt / 1000),
    description:
      typeof purchase === 'number'
        ? `CasePacket · ${accessMonthsLabel(purchase)} prepaid access · Includes GST`
        : 'change' in purchase
          ? 'CasePacket · Prepaid pass change · Includes GST'
          : `CasePacket · ${purchase.credits} Cloud AI credits · Valid 90 days · Includes GST`,
    callback_url: `${portalOrigin}/a/${encodeURIComponent(accountId)}/billing?checkout=${typeof purchase !== 'number' && 'credits' in purchase ? 'topup' : 'return'}`,
    callback_method: 'get',
    notify: { email: false, sms: false },
    reminder_enable: false,
  })
}

export function verifyPaymentWebhook(bytes: Buffer, signature: string | undefined) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
  if (!checkoutMode() || !secret || !signature || !/^[a-f0-9]{64}$/i.test(signature)) return false
  const expected = createHmac('sha256', secret).update(bytes).digest()
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
}
