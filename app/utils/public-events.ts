type Sample =
  | 'ocr'
  | 'pdf-engine'
  | 'automation'
  | 'matter-workspace'
  | 'validation'
  | 'volumes'
  | 'document-generation'
type EventName =
  | 'sample_changed'
  | 'workflow_click'
  | 'contact_click'
  | 'feature_view'
  | 'guide_read_complete'
  | 'faq_view'
export function publicEvent(name: EventName, details: Record<string, string> = {}) {
  try {
    const { gtag } = window as Window & { gtag?: (...args: unknown[]) => void }
    gtag?.('event', name, details)
  } catch {
    /* Optional analytics cannot interrupt a demo. */
  }
}

// Each interactive section is mounted once per page, including lazy hydration.
export function sampleTracker(feature_name: Sample) {
  let sent = false
  return () => {
    if (sent) return
    sent = true
    publicEvent('sample_changed', { feature_name })
  }
}
