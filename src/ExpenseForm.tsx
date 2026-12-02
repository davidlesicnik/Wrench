import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { todayDate, types } from './expenseHistory'
import { playHaptic } from './haptics'
import { Switch } from './Switch'
import type { ExpenseInput } from './offlineEntries'
import { usePanelSheet } from './usePanelSheet'

function formValues(form: HTMLFormElement) {
  return JSON.stringify(Array.from(new FormData(form)))
}

export function ExpenseForm({ url, close, saved, linked, enqueue }: {
  enqueue?: (body: ExpenseInput) => Promise<void>
  url?: string, close: () => void, saved: () => void,
  linked?: { description: string, fields: ReactNode, submit: (form: FormData) => Promise<void> }
}) {
  const [type, setType] = useState(linked ? 'Service' : 'Fuel')
  const [removal, setRemoval] = useState<FormData | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const sending = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const initialValues = useRef('')
  const previousFocus = useRef<HTMLElement | null>(null)
  const keepEditing = useRef<HTMLButtonElement>(null)
  const { dialog, swipe, dismiss, isClosing } = usePanelSheet(() => requestDismiss(true))

  useEffect(() => {
    const sheet = dialog.current!
    const viewport = window.visualViewport
    const fields = sheet.querySelector<HTMLDivElement>('.editor-fields')!
    const updateViewport = () => {
      if (!viewport) return
      sheet.style.setProperty('--sheet-viewport-height', `${viewport.height}px`)
      sheet.style.setProperty('--sheet-viewport-top', `${viewport.offsetTop}px`)
      const focused = document.activeElement
      if (focused instanceof HTMLElement && fields.contains(focused)) {
        const fieldBounds = focused.getBoundingClientRect()
        const scrollBounds = fields.getBoundingClientRect()
        if (fieldBounds.bottom > scrollBounds.bottom || fieldBounds.top < scrollBounds.top) {
          fields.scrollTop += fieldBounds.top < scrollBounds.top
            ? fieldBounds.top - scrollBounds.top - 8
            : fieldBounds.bottom - scrollBounds.bottom + 8
        }
      }
    }
    initialValues.current = formValues(form.current!)
    sheet.showModal()
    updateViewport()
    viewport?.addEventListener('resize', updateViewport)
    viewport?.addEventListener('scroll', updateViewport)
    return () => {
      viewport?.removeEventListener('resize', updateViewport)
      viewport?.removeEventListener('scroll', updateViewport)
      sheet.close()
    }
  }, [])
  useLayoutEffect(() => {
    if (confirmDiscard) {
      keepEditing.current?.focus()
    } else if (previousFocus.current) {
      previousFocus.current.focus({ preventScroll: true })
      previousFocus.current = null
    }
  }, [confirmDiscard])

  function requestDismiss(fromSwipe = false) {
    if (sending.current || confirmDiscard || isClosing()) return
    if (removal) { setRemoval(null); return }
    const fields = form.current!
    if (uncertain || (formValues(fields) === initialValues.current
      && !Array.from(fields.querySelectorAll('input')).some(input => input.validity.badInput))) {
      if (fromSwipe) playHaptic('impact')
      dismiss(close)
      return
    }

    previousFocus.current = fields.contains(document.activeElement)
      ? document.activeElement as HTMLElement
      : fields.querySelector('button')
    playHaptic('warning')
    setConfirmDiscard(true)
  }

  const today = todayDate()
  function reportSaveProblem(message: string, kind: 'error' | 'warning' = 'error') {
    if (dialog.current?.open) playHaptic(kind)
    setError(message)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending.current || uncertain || isClosing()) return
    const data = new FormData(event.currentTarget)
    if (linked && data.get('reminderAction') === 'remove') { setRemoval(data); return }
    await send(data)
  }

  async function send(data: FormData) {
    if (sending.current || isClosing()) return
    const body = { ...Object.fromEntries(data), isFillToFull: data.has('isFillToFull'), missedFuelUp: data.has('missedFuelUp'), isRecurring: data.has('isRecurring') }
    sending.current = true
    setBusy(true)
    setError('')
    try {
      if (linked) { await linked.submit(data); dismiss(saved, true); return }
      if (enqueue) { await enqueue(body); dismiss(saved, true); return }
      const response = await fetch(url!, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (response.ok) { dismiss(saved, true); return }
      if ([401, 403].includes(response.status)) {
        reportSaveProblem('The configured key needs permission to add expenses.')
        return
      }
      if ([400, 413, 422].includes(response.status)) {
        reportSaveProblem('The expense was rejected. Check the fields and try again.')
        return
      }
      throw new Error()
    } catch (cause) {
      if (linked || enqueue) { reportSaveProblem(cause instanceof Error ? cause.message : 'Could not save on this device.'); return }
      setUncertain(true)
      reportSaveProblem('Save could not be confirmed. Check the expense list before entering it again.', 'warning')
    } finally {
      sending.current = false
      setBusy(false)
    }
  }
  return <dialog ref={dialog} className="panel-dialog expense-editor"
    aria-labelledby={confirmDiscard || removal ? 'discard-title' : 'expense-title'} onCancel={event => {
      event.preventDefault()
      if (isClosing()) return
      if (removal) setRemoval(null)
      else if (confirmDiscard) setConfirmDiscard(false)
      else requestDismiss()
    }}>
  <form ref={form} hidden={confirmDiscard || removal !== null} onSubmit={submit}>
    <header className="editor-bar sheet-swipe-area" {...swipe}>
      <button className="secondary" type="button" autoFocus disabled={busy} onClick={() => requestDismiss()}>{uncertain ? 'Close' : 'Cancel'}</button>
      <h2 id="expense-title">{linked ? "Record service" : "Add expense"}</h2>
      <button aria-label={linked || enqueue ? "Save on this device" : "Save expense"} disabled={busy || uncertain}>{busy ? 'Saving…' : 'Save'}</button>
    </header>
    {error && <p className="editor-error" role="alert">{error}</p>}
    <div className="editor-fields">
      <fieldset disabled={busy || uncertain} aria-label="Expense details">
        {!linked && <label>Expense type<select name="type" value={type} onChange={event => {
          playHaptic('selection')
          setType(event.target.value)
        }}>{types.map(t => <option key={t}>{t}</option>)}</select></label>}
        <label>Date<input type="date" name="date" defaultValue={today} required/></label>
        <label>Total cost<input type="number" inputMode="decimal" min="0" step=".01" name="cost" required/></label>
        {type !== 'Tax' && <label>Odometer or hours<input type="number" inputMode="numeric" min="0" step="1" name="odometer" required/></label>}
        {type === 'Fuel'
          ? <label>Fuel consumed<input type="number" inputMode="decimal" min=".001" step=".001" name="fuelConsumed" required/></label>
          : <label>Description<input name="description" defaultValue={linked?.description} required/></label>}
      </fieldset>
      {(type === 'Fuel' || type === 'Tax') && <fieldset className="editor-options" disabled={busy || uncertain} aria-label="Options">
        {type === 'Fuel' ? <><Switch label="Filled to full" name="isFillToFull" defaultChecked/>
          <Switch label="Missed fuel-up" name="missedFuelUp"/>
        </> : <Switch label="Recurring tax" name="isRecurring"/>}
      </fieldset>}
      <fieldset disabled={busy || uncertain}>
        <label>Notes<textarea name="notes" rows={2}/></label>
      </fieldset>
      {linked && <fieldset disabled={busy}>{linked.fields}</fieldset>}
    </div>
  </form>
  {removal && <section className="discard-prompt">
    <h2 id="discard-title">Permanently remove reminder?</h2>
    <p>{linked?.description} and its recurring schedule will be removed after the service syncs.</p>
    <div className="discard-actions">
      <button className="secondary" type="button" autoFocus onClick={() => setRemoval(null)}>Keep editing</button>
      <button className="discard-button" type="button" onClick={() => { setRemoval(null); void send(removal) }}>Remove permanently</button>
    </div>
  </section>}
  {confirmDiscard && <section className="discard-prompt">
    <h2 id="discard-title">Discard expense?</h2>
    <p>Your changes will be lost.</p>
    <div className="discard-actions">
      <button className="secondary" type="button" ref={keepEditing} onClick={() => setConfirmDiscard(false)}>Keep editing</button>
      <button className="discard-button" type="button" onClick={() => dismiss(close)}>Discard</button>
    </div>
  </section>}
  </dialog>
}
