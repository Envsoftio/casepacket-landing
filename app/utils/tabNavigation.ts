/** Horizontal tablists wrap at either end and leave other keys to the browser. */
export function tabDestination(event: KeyboardEvent, index: number, count: number) {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  const destinations: Record<string, number> = {
    ArrowLeft: (index + count - 1) % count,
    ArrowRight: (index + 1) % count,
    Home: 0,
    End: count - 1,
  }
  if (!Object.hasOwn(destinations, event.key)) return
  event.preventDefault()
  return destinations[event.key]
}
