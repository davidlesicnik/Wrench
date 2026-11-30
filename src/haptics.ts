const preferenceKey = 'wrench.haptics'
const patterns = {
  selection: 8,
  impact: 14,
  success: [10, 32, 16],
  warning: [20, 45, 10],
  error: [24, 40, 24]
}

let enabled = true
try { enabled = localStorage.getItem(preferenceKey) !== 'off' } catch { /* Storage can be blocked. */ }

export function hapticsEnabled() {
  return enabled
}

export function setHapticsEnabled(value: boolean) {
  enabled = value
  try { localStorage.setItem(preferenceKey, value ? 'on' : 'off') } catch { /* Keep the session preference. */ }
  if (!value) navigator.vibrate?.(0)
}

export function playHaptic(kind: keyof typeof patterns) {
  return enabled && (navigator.vibrate?.(patterns[kind]) ?? false)
}

let lastTick = -Infinity

export function playSelectionTick() {
  const now = performance.now()
  if (now - lastTick < 55 || !playHaptic('selection')) return false
  lastTick = now
  return true
}
