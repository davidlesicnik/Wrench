import { useRef, type Touch, type TouchEvent } from 'react'

export function useSheetSwipe(onSwipe: () => void, canStart = (target: EventTarget) =>
  !(target instanceof Element && target.closest('button')), move?: (offset: number) => void) {
  const start = useRef<{ id: number, x: number, y: number } | null>(null)

  function reset() {
    start.current = null
    move?.(0)
  }

  function distance(touch: Touch | undefined) {
    const origin = start.current
    if (!origin || !touch || touch.identifier !== origin.id) return 0
    const down = touch.clientY - origin.y
    return down > 1.5 * Math.abs(touch.clientX - origin.x) ? down : 0
  }

  return {
    onTouchStart(event: TouchEvent<HTMLElement>) {
      reset()
      if (event.touches.length !== 1 || !canStart(event.target)) return
      const touch = event.touches[0]
      start.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY }
    },
    onTouchMove(event: TouchEvent<HTMLElement>) {
      if (move && start.current) move(distance(event.touches.length === 1 ? event.touches[0] : undefined))
    },
    onTouchEnd(event: TouchEvent<HTMLElement>) {
      if (!event.touches.length && distance(event.changedTouches[0]) >= 64) onSwipe()
      reset()
    },
    onTouchCancel: reset
  }
}
