import { applicationFailure } from './application-error.ts'

export function reportDays(value: unknown) {
  if (value === undefined || value === '30') return 30
  if (value === '7') return 7
  if (value === '90') return 90
  applicationFailure(422)
}

export function reportPage(value: unknown, limit = 1000) {
  if (value === undefined) return 1
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,4}$/.test(value) || Number(value) > limit)
    applicationFailure(422)
  return Number(value)
}
