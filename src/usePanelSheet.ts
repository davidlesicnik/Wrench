import { useRef } from 'react'
import { useSheetSwipe } from './useSheetSwipe'

export function usePanelSheet(requestDismiss: () => void) {
  const dialog = useRef<HTMLDialogElement>(null)
  const isClosing = () => dialog.current?.hasAttribute('data-closing') ?? false
  const swipe = useSheetSwipe(requestDismiss, target => !isClosing() &&
    !(target instanceof Element && target.closest('button')), offset => {
    const sheet = dialog.current
    if (!sheet) return
    sheet.toggleAttribute('data-dragging', offset > 0 && !isClosing())
    sheet.style.setProperty('--sheet-offset', `${offset}px`)
  })

  function dismiss(close: () => void, completeAfterRemoval = false) {
    const sheet = dialog.current
    if (!sheet?.open) {
      if (completeAfterRemoval) close()
      return
    }
    if (isClosing()) return
    const finish = () => {
      if (sheet.isConnected) sheet.close()
      if (sheet.isConnected || completeAfterRemoval) close()
    }
    sheet.setAttribute('data-closing', '')
    sheet.removeAttribute('data-dragging')
    // Resolve the new transition while the native dialog is still modal.
    void sheet.offsetWidth
    const animations = sheet.getAnimations()
    if (animations.length === 0) finish()
    else void Promise.allSettled(animations.map(animation => animation.finished)).then(finish)
  }

  return { dialog, swipe, dismiss, isClosing }
}
