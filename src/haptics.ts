const patterns = {
  selection: 8,
  impact: 14,
  success: [10, 32, 16],
  warning: [20, 45, 10],
  error: [24, 40, 24]
}

export function playHaptic(kind: keyof typeof patterns) {
  return navigator.vibrate?.(patterns[kind]) ?? false
}

let lastTick = -Infinity

export function playSelectionTick() {
  const now = performance.now()
  if (now - lastTick < 55 || !playHaptic('selection')) return false
  lastTick = now
  return true
}
