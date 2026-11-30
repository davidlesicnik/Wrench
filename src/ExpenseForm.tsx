import { useEffect, useRef, useState, type FormEvent } from 'react'
import { todayDate, types } from './expenseHistory'

export function ExpenseForm({ url, close, saved }: { url: string, close: () => void, saved: () => void }) {
  const [type, setType] = useState('Fuel')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const sending = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const sheet = dialog.current!
    sheet.showModal()
    return () => sheet.close()
  }, [])
  const today = todayDate()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending.current || uncertain) return
    const data = new FormData(event.currentTarget)
    const body = { ...Object.fromEntries(data), isFillToFull: data.has('isFillToFull'), missedFuelUp: data.has('missedFuelUp'), isRecurring: data.has('isRecurring') }
    sending.current = true
    setBusy(true)
    setError('')
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (response.ok) { saved(); return }
      if ([401, 403].includes(response.status)) { setError('The configured key needs permission to add expenses.'); return }
      if ([400, 413, 422].includes(response.status)) { setError('The expense was rejected. Check the fields and try again.'); return }
      throw new Error()
    } catch {
      setUncertain(true)
      setError('Save could not be confirmed. Check the expense list before entering it again.')
    } finally {
      sending.current = false
      setBusy(false)
    }
  }
  return <dialog ref={dialog} className="panel-dialog expense-editor" aria-labelledby="expense-title" onCancel={event => {
    event.preventDefault()
    if (!sending.current) close()
  }}><form onSubmit={submit}>
    <header className="editor-bar">
      <button className="secondary" type="button" disabled={busy} onClick={close}>{uncertain ? 'Close' : 'Cancel'}</button>
      <h2 id="expense-title">Add expense</h2>
      <button aria-label="Save expense" disabled={busy || uncertain}>{busy ? 'Saving…' : 'Save'}</button>
    </header>
    <fieldset disabled={busy || uncertain}>
      <label>Expense type<select name="type" value={type} onChange={e => setType(e.target.value)}>{types.map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Date<input type="date" name="date" defaultValue={today} required/></label>
      <label>Total cost<input type="number" min="0" step=".01" name="cost" required/></label>
      {type !== 'Tax' && <label>Odometer or hours<input type="number" min="0" step="1" name="odometer" required/></label>}
      {type === 'Fuel' ? <>
        <label>Fuel consumed<input type="number" min=".001" step=".001" name="fuelConsumed" required/></label>
        <label className="check"><input type="checkbox" name="isFillToFull" defaultChecked/>Filled to full</label>
        <label className="check"><input type="checkbox" name="missedFuelUp"/>Missed fuel-up</label>
      </> : <label>Description<input name="description" required/></label>}
      {type === 'Tax' && <label className="check"><input type="checkbox" name="isRecurring"/>Recurring tax</label>}
      <label>Notes<textarea name="notes" rows={2}/></label>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form></dialog>
}
