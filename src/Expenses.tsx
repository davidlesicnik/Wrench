import { Link } from 'react-router-dom'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Vehicle } from './vehicles'

type Expense = { id: number | string, type: string, date: string, cost: number | string, description?: string, notes?: string }
const types = ['Fuel', 'Service', 'Repair', 'Upgrade', 'Tax']
type LoadedExpense = Expense & { calendarDate: string, cents: number }

function calendarDate(value: string) {
  const iso = /^(\d{4}-\d{2}-\d{2})(?:$|[T ])/.exec(value)
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value)
  const date = iso?.[1] ?? (local && `${local[3]}-${local[1].padStart(2, '0')}-${local[2].padStart(2, '0')}`)
  if (!date) return ''
  const utc = new Date(date)
  return Number.isFinite(utc.getTime()) && utc.toISOString().startsWith(date) ? date : ''
}

const money = new Intl.NumberFormat('en-US', {
  useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2
})
const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })

function ExpenseForm({ ios, url, close, saved }: { ios: boolean, url: string, close: () => void, saved: () => void }) {
  const [type, setType] = useState('Fuel')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const sending = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const sheet = dialog.current!
    if (ios) sheet.showModal()
    else sheet.show()
    return () => sheet.close()
  }, [ios])
  const now = new Date()
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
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
  return <dialog ref={dialog} className="expense-editor" aria-labelledby="expense-title" onCancel={event => {
    event.preventDefault()
    if (!sending.current) close()
  }}><form onSubmit={submit}>
    <header className="editor-bar">
      {ios && <button type="button" disabled={busy} onClick={close}>{uncertain ? 'Close' : 'Cancel'}</button>}
      <h2 id="expense-title">Add expense</h2>
      {ios && <button aria-label="Save expense" disabled={busy || uncertain}>{busy ? 'Saving…' : 'Save'}</button>}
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
    {!ios && <div className="actions"><button disabled={busy || uncertain}>{busy ? 'Saving…' : 'Save expense'}</button>
      <button className="secondary" type="button" disabled={busy} onClick={close}>{uncertain ? 'Check expenses' : 'Cancel'}</button></div>}
  </form></dialog>
}

export function Expenses({ vehicle, ios }: { vehicle: Vehicle, ios: boolean }) {
  const url = '/api/vehicles/' + vehicle.id + '/expenses'
  const [history, setHistory] = useState<{ rows: LoadedExpense[], missing: string[] } | null>(null)
  const [error, setError] = useState(false)
  const [category, setCategory] = useState('All')
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const addButton = useRef<HTMLButtonElement>(null)
  function finishEditing() {
    setEditing(false)
    refresh()
    requestAnimationFrame(() => addButton.current?.focus({ preventScroll: true }))
  }
  function refresh() { setError(false); setAttempt(a => a + 1) }
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok) throw new Error()
        const { rows, missing }: { rows: Expense[], missing: string[] } = await response.json()
        const expenses = rows.map(row => ({
          ...row, calendarDate: calendarDate(row.date), cents: Number(money.format(Number(row.cost)).replace('.', ''))
        })).sort((a, b) => b.calendarDate.localeCompare(a.calendarDate))
        if (!controller.signal.aborted) setHistory({ rows: expenses, missing })
      } catch { if (!controller.signal.aborted) setError(true) }
    }
    void load()
    return () => controller.abort()
  }, [url, attempt])
  const all = category === 'All'
  const unavailable = history?.missing.filter(type => all || type === category) ?? []
  const rows = history?.rows.filter(row => all || row.type === category)
  return <main>{!ios && <Link to="/">‹ My vehicles</Link>}<h1>{vehicle.make} {vehicle.model}</h1>
    {editing && <ExpenseForm ios={ios} url={url} close={finishEditing} saved={() => { setSaved(true); finishEditing() }}/>}
    {(!editing || ios) && <>
      <header><h2>Expenses</h2><button ref={addButton} aria-label="Add expense" className="add-expense" onClick={() => { setSaved(false); setEditing(true) }}>{ios ? '+' : 'Add expense'}</button></header>
      <label className="expense-category">Category
        <select value={category} onChange={event => setCategory(event.target.value)}>
          {['All', ...types].map(type => <option key={type}>{type}</option>)}
        </select>
      </label>
      {saved && <p role="status">Expense saved.</p>}
      {(error || unavailable.length > 0) && <p role="alert">Could not load {error ? 'all' : unavailable.join(', ')} expenses. <button onClick={refresh}>Retry</button></p>}
      {!error && (!rows ? <p role="status">Loading expenses…</p> :
        !all && unavailable.length ? null :
        rows.length ? <ExpenseList rows={rows} partial={unavailable.length > 0}/> :
        all ? <p>{unavailable.length ? 'No entries in the available categories.' : 'No expenses yet.'}</p> :
        <div><p>No {category.toLowerCase()} expenses yet.</p>
          <button onClick={() => setCategory('All')}>Show all expenses</button>
        </div>)}
    </>}
  </main>
}

function ExpenseList({ rows, partial }: { rows: LoadedExpense[], partial: boolean }) {
  const sections = new Map<string, { entries: LoadedExpense[], cents: number }>()
  for (const row of rows) {
    const month = row.calendarDate.slice(0, 7)
    const section = sections.get(month) ?? { entries: [], cents: 0 }
    section.entries.push(row)
    section.cents += row.cents
    sections.set(month, section)
  }
  return <>{Array.from(sections, ([month, { entries, cents }]) => <section className="expense-section" key={month}>
    <h3><span>{month ? monthName.format(new Date(month + '-01')) : 'Unknown date'}</span>{' '}
      <span className="expense-total">{partial ? 'Partial total' : 'Total'} {money.format(cents / 100)}</span>
    </h3>
    <ul>{entries.map(row => <li className="expense" key={row.type + ':' + row.id}><div>
      <strong>{row.description || row.type}</strong><small>{row.description ? row.type + ' · ' : ''}{row.date}</small>
      {row.notes && <p>{row.notes}</p>}</div><b>{money.format(row.cents / 100)}</b></li>)}</ul>
  </section>)}</>
}
