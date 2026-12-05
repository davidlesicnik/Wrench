import { useLayoutEffect, useRef } from 'react'
import { useSheetSwipe } from './useSheetSwipe'

const sheetEntry = 'wrenchSheet'
let activeSheet: symbol | null = null

export function useSheetHistory() {
  useLayoutEffect(() => {
    function skipClosedSheet(event?: PopStateEvent) {
      if (activeSheet || !history.state?.[sheetEntry]) return
      // Closed sheets can still be in the browser's forward history.
      event?.stopImmediatePropagation()
      history.back()
    }
    window.addEventListener('popstate', skipClosedSheet, true)
    skipClosedSheet()
    return () => window.removeEventListener('popstate', skipClosedSheet, true)
  }, [])
}

export function usePanelSheet(requestDismiss: () => void, scrollSelector?: string) {
  const dialog = useRef<HTMLDialogElement>(null)
  const request = useRef(requestDismiss)
  request.current = requestDismiss
  const afterBack = useRef<(() => void) | null>(null)
  const entry = useRef<symbol | null>(null)

  useLayoutEffect(() => {
    const sheet = dialog.current!
    const instance = Symbol()
    const url = location.href
    const routeKey = history.state?.key
    const push = () => history.pushState({ ...history.state, [sheetEntry]: true }, '', url)
    if (!history.state?.[sheetEntry]) push()
    entry.current = activeSheet = instance
    function onBack(event: PopStateEvent) {
      if (activeSheet !== instance || location.href !== url || event.state?.key !== routeKey || event.state?.[sheetEntry]) return
      if (afterBack.current) {
        const complete = afterBack.current
        afterBack.current = null
        complete()
      } else {
        // Keep the sheet in history while the user decides whether to discard.
        push()
        request.current()
      }
    }
    window.addEventListener('popstate', onBack)
    const viewport = window.visualViewport
    const fields = scrollSelector ? sheet.querySelector<HTMLElement>(scrollSelector) : null
    let revealFrame = 0
    function revealFocused() {
      cancelAnimationFrame(revealFrame)
      revealFrame = requestAnimationFrame(() => {
        const focused = document.activeElement
        if (!(focused instanceof HTMLElement) || !fields?.contains(focused)) return
        const field = focused.getBoundingClientRect()
        const bounds = fields.getBoundingClientRect()
        if (field.top < bounds.top) fields.scrollTop += field.top - bounds.top - 8
        else if (field.bottom > bounds.bottom) fields.scrollTop += field.bottom - bounds.bottom + 8
      })
    }
    function updateViewport() {
      if (viewport) {
        sheet.style.setProperty('--sheet-viewport-height', `${viewport.height}px`)
        sheet.style.setProperty('--sheet-viewport-top', `${viewport.offsetTop}px`)
      }
      revealFocused()
    }
    if (fields) {
      updateViewport()
      window.addEventListener('resize', updateViewport)
      viewport?.addEventListener('resize', updateViewport)
      viewport?.addEventListener('scroll', updateViewport)
      fields.addEventListener('focusin', revealFocused)
    }
    return () => {
      window.removeEventListener('popstate', onBack)
      window.removeEventListener('resize', updateViewport)
      viewport?.removeEventListener('resize', updateViewport)
      viewport?.removeEventListener('scroll', updateViewport)
      fields?.removeEventListener('focusin', revealFocused)
      cancelAnimationFrame(revealFrame)
      entry.current = null
      if (activeSheet === instance) activeSheet = null
      // An editor can replace a detail sheet in the same commit.
      queueMicrotask(() => {
        if (!activeSheet && location.href === url && history.state?.[sheetEntry]) history.back()
      })
    }
  }, [scrollSelector])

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
    const complete = () => {
      if (sheet.isConnected) sheet.close()
      if (sheet.isConnected || completeAfterRemoval) close()
    }
    const finish = () => {
      if (entry.current && activeSheet === entry.current && history.state?.[sheetEntry]) {
        afterBack.current = complete
        history.back()
      } else complete()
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
