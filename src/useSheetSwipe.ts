import { useRef, type TouchEvent } from 'react'

export function useSheetSwipe(dismiss: () => void) {
  const start = useRef<{ id: number, x: number, y: number } | null>(null)

  return {
    onTouchStart(event: TouchEvent<HTMLElement>) {
      start.current = null
      if (event.touches.length !== 1 || (event.target instanceof Element && event.target.closest('button'))) return
      const touch = event.touches[0]
      start.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY }
    },
    onTouchEnd(event: TouchEvent<HTMLElement>) {
      const origin = start.current
      start.current = null
      const touch = event.changedTouches[0]
      if (!origin || !touch || touch.identifier !== origin.id || event.touches.length) return
      const down = touch.clientY - origin.y
      const across = Math.abs(touch.clientX - origin.x)
      if (down >= 64 && down > 1.5 * across) dismiss()
    },
    onTouchCancel() {
      start.current = null
    }
  }
}
