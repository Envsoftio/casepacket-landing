// Keep a reading pause before and after the scroll that reveals a tall panel.
const revealStart = 0.16
const revealLength = 0.66

function clamp(value: number, max = 1) {
  return Math.max(0, Math.min(value, max))
}

export function tourProgress(position: number, count: number) {
  const progress = clamp(position, count)
  const index = Math.min(Math.floor(progress), count - 1)
  const fraction = progress - index
  return {
    index,
    fill: 0.18 + fraction * 0.82,
    revealed: clamp((fraction - revealStart) / revealLength),
  }
}

// Invert the reveal calculation when keyboard focus would be outside the frame.
export function revealPosition(index: number, portion: number) {
  return index + revealStart + revealLength * clamp(portion)
}
