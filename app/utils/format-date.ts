const indianDateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
})

// Reporting days are grouped by UTC in the API.
const utcDay = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})

export function formatDateTime(value: number | Date) {
  return indianDateTime.format(value)
}

export function formatUtcDay(value: number | Date) {
  return utcDay.format(value)
}
