export function foregroundTime(seconds: number) {
  if (!seconds) return 'Not recorded'
  if (seconds < 60) return 'Less than 1 min'
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return hours ? hours + ' hr ' + minutes + ' min' : minutes + ' min'
}
