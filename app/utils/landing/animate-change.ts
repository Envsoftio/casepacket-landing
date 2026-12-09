import type { ObjectDirective } from 'vue'
import { playMotion } from '~/composables/useMotion'

const activeAnimations = new WeakMap<HTMLElement, Animation>()

export const vAnimateChange: ObjectDirective<HTMLElement, unknown> = {
  updated(element, { value, oldValue }) {
    if (Object.is(value, oldValue)) return

    activeAnimations.get(element)?.cancel()
    const animation = playMotion(
      element,
      [
        { opacity: 0.64, translate: '0 7px', clipPath: 'inset(35% 0 0)' },
        { opacity: 1, translate: '0 0', clipPath: 'inset(0)' },
      ],
      200,
    )
    if (animation) activeAnimations.set(element, animation)
  },
  unmounted(element) {
    activeAnimations.get(element)?.cancel()
  },
}

export function captureRows(root: HTMLElement | null) {
  const previous = new Map<string, DOMRect>()
  if (!document.documentElement.classList.contains('motion-ready')) return previous
  root?.querySelectorAll<HTMLElement>('[data-document]').forEach((row) => {
    previous.set(row.dataset.document!, row.getBoundingClientRect())
  })
  return previous
}

export function animateRows(root: HTMLElement | null, previous: Map<string, DOMRect>) {
  if (!previous.size) return
  root?.querySelectorAll<HTMLElement>('[data-document]').forEach((row) => {
    const old = previous.get(row.dataset.document!)
    if (!old) return
    const next = row.getBoundingClientRect()
    const x = old.left - next.left
    const y = old.top - next.top
    if (x || y) playMotion(row, [{ translate: x + 'px ' + y + 'px' }, { translate: '0 0' }], 260)
  })
}
