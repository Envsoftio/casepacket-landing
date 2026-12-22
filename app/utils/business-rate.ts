export function businessRate(numerator: number, denominator: number) {
  return denominator ? ((100 * numerator) / denominator).toFixed(1) + '%' : '—'
}
