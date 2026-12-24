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
