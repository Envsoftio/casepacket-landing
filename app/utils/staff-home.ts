export function staffHome(role: string | null | undefined) {
  return role === 'product_analyst' ? '/internal/ai-analytics' : '/internal/overview'
}
