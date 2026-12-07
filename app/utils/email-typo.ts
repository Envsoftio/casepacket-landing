const domains = [
  'gmail.com',
  'yahoo.com',
  'yahoo.co.in',
  'outlook.com',
  'hotmail.com',
  'rediffmail.com',
  'icloud.com',
]

function oneEdit(from: string, to: string) {
  if (from === to || Math.abs(from.length - to.length) > 1) return false
  const shortest = from.length <= to.length ? from : to
  const longest = from.length <= to.length ? to : from
  let index = 0
  while (index < shortest.length && shortest[index] === longest[index]) index++
  if (shortest.length !== longest.length) return shortest.slice(index) === longest.slice(index + 1)
  if (shortest.slice(index + 1) === longest.slice(index + 1)) return true
  return (
    shortest[index] === longest[index + 1] &&
    shortest[index + 1] === longest[index] &&
    shortest.slice(index + 2) === longest.slice(index + 2)
  )
}

export function emailTypo(value: string) {
  const [local, domain, extra] = value.trim().split('@')
  if (
    !local ||
    !domain?.includes('.') ||
    extra !== undefined ||
    domains.includes(domain.toLowerCase())
  )
    return null
  const suggestion = domains.find((candidate) => oneEdit(domain.toLowerCase(), candidate))
  return suggestion ? local + '@' + suggestion : null
}
