export const maximumAccessMonths = 12

// Paise, per advocate or paid Chamber seat. Existing plans opt in explicitly.
export const cloudPasses = {
  junior: { monthly: 19900, annual: 149900, increment: 0, credits: 200 },
  'junior-plus': { monthly: 29900, annual: 269900, increment: 10000, credits: 2200 },
  solo: { monthly: 39900, annual: 299900, increment: 0, credits: 1000 },
  'solo-plus': { monthly: 49900, annual: 419900, increment: 10000, credits: 3000 },
  'solo-pro': { monthly: 69900, annual: 659900, increment: 30000, credits: 7000 },
  chamber: { monthly: 34900, annual: 249900, increment: 0, credits: 1000 },
  'chamber-plus': { monthly: 44900, annual: 369900, increment: 10000, credits: 3000 },
} as const
export type CloudPass = keyof typeof cloudPasses

export function isCloudPass(value: unknown): value is CloudPass {
  return typeof value === 'string' && Object.hasOwn(cloudPasses, value)
}

export function passPrice(
  monthlyPrice: number,
  units: number,
  months: number,
  discount: number,
  pass?: CloudPass | null,
) {
  if (!pass) return prepaidPrice(monthlyPrice * units, months, discount)
  const { monthly, annual, increment } = cloudPasses[pass]
  const subtotal = monthly * months * units
  const base = prepaidPrice((monthly - increment) * units, months, months === 1 ? 0 : discount)
  const total = months === 12 ? annual * units : base.total + increment * months * units
  return {
    subtotal,
    total,
    savings: subtotal - total,
    discountPercent: months === 12 ? 0 : base.discountPercent,
  }
}
export interface PrepaidDiscount {
  minimumMonths: number
  discountPercent: number
}

export function accessMonthsLabel(months: number) {
  return `${months} ${months === 1 ? 'month' : 'months'}`
}

export function accessDiscountPercent(months: number, discounts: readonly PrepaidDiscount[]) {
  return discounts.findLast((discount) => months >= discount.minimumMonths)?.discountPercent ?? 0
}

export function prepaidPrice(monthlyAmount: number, months: number, discountPercent: number) {
  const subtotal = monthlyAmount * months
  const total = Math.max(100, Math.floor((subtotal * (100 - discountPercent) + 50) / 100))
  return { subtotal, discountPercent, total, savings: subtotal - total }
}
