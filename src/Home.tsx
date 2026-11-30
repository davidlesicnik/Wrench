import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ExpenseForm } from './Expenses'
import { expenseUrl, todayDate, useExpenseHistory, type LoadedExpense } from './expenseHistory'
import { fuelConsumption, homeOverview, nextMaintenance, numberValue } from './homeOverview'
import type { Vehicle } from './vehicles'

const currency = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR' })
const money = (cents: number) => currency.format(cents / 100)
const reading = new Intl.NumberFormat()
const consumption = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const month = new Intl.DateTimeFormat(undefined, { month: 'long', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
const longDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

const icons = {
  gauge: 'M4 19h16a9 9 0 1 0-16 0Z M12 15l4-5 M6 13h1 M11 7v1',
  fuel: 'M3 21h11 M5 21V4h8v17 M7 7h4v4H7z M13 14h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-7l-4-5 M21 12h-2a2 2 0 0 1-2-2V9',
  tool: 'M20.7 7a5 5 0 0 1-6.5 5L7 19.3A2 2 0 0 1 4.1 16.5l7.4-7.1a5 5 0 0 1 5-6.3L14 5.6l.9 2.5 2.5.9L20.7 7Z',
  tax: 'M6 4h12v16l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
  upgrade: 'M5 12l7-7 7 7 M12 5v14',
  back: 'M20 12H4m7-7-7 7 7 7',
  chevron: 'm9 6 6 6-6 6',
  plus: 'M12 5v14M5 12h14'
}

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>
}

function useReminders(vehicleId: number) {
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(`/api/vehicles/${vehicleId}/reminders`, { signal: controller.signal })
        if (!response.ok) throw new Error()
        const rows: Record<string, unknown>[] = await response.json()
        if (!controller.signal.aborted) setRows(rows)
      } catch { if (!controller.signal.aborted) setError(true) }
    }
    void load()
    return () => controller.abort()
  }, [vehicleId, attempt])
  return { rows, error, retry: () => { setError(false); setAttempt(a => a + 1) } }
}

function ExpenseDetail({ row, unit, close }: { row: LoadedExpense, unit: string, close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const odometer = numberValue(row.odometer)
  useEffect(() => {
    const sheet = dialog.current!
    sheet.showModal()
    return () => sheet.close()
  }, [])
  return <dialog className="home-detail" ref={dialog} aria-labelledby="home-detail-title" onClose={close}>
    <header><h2 id="home-detail-title">{row.description || row.type}</h2>
      <form method="dialog"><button type="submit" className="secondary">Close</button></form>
    </header>
    <p>{row.type} · {longDate.format(new Date(row.calendarDate))}</p>
    <p><strong>{money(row.cents)}</strong>{odometer !== null && <> · {reading.format(odometer)} {unit}</>}</p>
    {row.notes && <p className="home-detail-notes">{row.notes}</p>}
  </dialog>
}

export function Home({ vehicle, ios, themePicker }: { vehicle: Vehicle, ios: boolean, themePicker: ReactNode }) {
  const { history, error, refresh } = useExpenseHistory(vehicle.id)
  const reminders = useReminders(vehicle.id)
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  const [selected, setSelected] = useState<LoadedExpense | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const today = todayDate()
  const expensesPath = `/vehicles/${vehicle.id}/expenses`
  const overview = history && !error ? homeOverview(history.rows, today) : null
  const mileage = overview?.mileage
  const unit = vehicle.useHours ? 'h' : vehicle.odometerUnit?.trim() || 'km'
  const fuelUnit = `${vehicle.isElectric ? 'kWh' : 'L'}/${vehicle.useHours ? 'h' : '100 ' + unit}`
  const fuelAvailable = overview && !history?.missing.includes('Fuel')
  const fuel = fuelAvailable ? fuelConsumption(overview.recorded, vehicle.useHours ? 1 : 100) : null
  const reminder = reminders.rows && nextMaintenance(reminders.rows, mileage?.value ?? null)
  const partial = Boolean(history?.missing.length)
  const difference = overview ? overview.fuelCents + overview.otherCents - overview.previousCents : 0

  function finishEditing() {
    setEditing(false)
    refresh()
    requestAnimationFrame(() => addButton.current?.focus({ preventScroll: true }))
  }

  return <main className="vehicle-home">
    <header className="home-header">
      <Link to="/" className="home-back" aria-label="My vehicles"><Icon name="back"/></Link>
      <div><h1>Home</h1><p>{vehicle.year} {vehicle.make} {vehicle.model}</p></div>
      {themePicker}
    </header>

    <div className="home-content">
      {(error || partial) && <p className="home-error" role="alert">
        {error ? 'Could not load expenses.' : `Could not load ${history?.missing.join(', ')} expenses. Home shows available records.`}
        {' '}<button className="secondary" onClick={refresh}>Retry</button>
      </p>}
      {!history && !error && <p className="home-loading" role="status">Loading vehicle activity…</p>}

      <section className="home-mileage" aria-labelledby="home-mileage-title">
        <span className="home-gauge"><Icon name="gauge"/></span>
        <div>
          <h2 id="home-mileage-title">{vehicle.useHours ? 'Recorded hours' : 'Recorded mileage'}</h2>
          {mileage ? <>
            <p><strong>{reading.format(mileage.value)}</strong> {unit}</p>
            <time dateTime={mileage.date}>{longDate.format(new Date(mileage.date))}</time>
          </> : <p className="home-note">{overview ? 'No recorded reading' : '—'}</p>}
        </div>
      </section>

      <section className="home-card" aria-labelledby="home-maintenance-title">
        <h2 id="home-maintenance-title">Next maintenance</h2>
        {reminders.error ? <p>Could not load reminders. <button className="secondary" onClick={reminders.retry}>Retry reminders</button></p>
          : reminder ? <>
            <p className="home-reminder">{reminder.title}</p>
            <p className="home-note">{[
              reminder.date && `Due ${longDate.format(new Date(reminder.date))}`,
              reminder.remaining !== null
                ? (reminder.remaining < 0 ? `${reading.format(-reminder.remaining)} ${unit} overdue` : reminder.remaining === 0 ? 'Due now' : `${reading.format(reminder.remaining)} ${unit} remaining`)
                : reminder.target !== null && `At ${reading.format(reminder.target)} ${unit}`
            ].filter(Boolean).join(' · ')}</p>
          </> : <p className="home-note">{reminders.rows ? 'No scheduled maintenance' : 'Loading reminders…'}</p>}
      </section>

      <section className="home-card" aria-labelledby="home-fuel-title">
        <h2 id="home-fuel-title" className="home-icon-title"><Icon name="fuel"/> {vehicle.isElectric ? 'Energy consumption' : 'Fuel consumption'}</h2>
        <div className="home-pair home-fuel-values">
          {([['Average', fuel?.average], ['Latest', fuel?.latest]] as const).map(([label, value]) => <div key={label}>
            <span>{label}</span><strong>{value == null ? '—' : consumption.format(value)}</strong><span>{fuelUnit}</span>
          </div>)}
        </div>
        {fuel && fuel.latest === null && <p className="home-note">Consumption appears after consecutive full {vehicle.isElectric ? 'charges' : 'fill-ups'}.</p>}
      </section>

      <section className="home-card home-spending" aria-labelledby="home-spending-title">
        <h2 id="home-spending-title"><Link to={`${expensesPath}?through=${today}`}>
          Spending · {month.format(new Date(today))}<Icon name="chevron"/>
        </Link></h2>
        {overview && <>
          <strong className="home-spending-total">{money(overview.fuelCents + overview.otherCents)}</strong>
          <p className="home-note">{partial ? 'Partial total so far this month' : 'Spent so far this month'}</p>
          <div className="home-pair home-breakdown">
            <div><span>{vehicle.isElectric ? 'Charging' : 'Fuel'}</span><strong>{money(overview.fuelCents)}</strong></div>
            <div><span>Other</span><strong>{money(overview.otherCents)}</strong></div>
          </div>
          <div className="home-pair home-comparison">
            <div><strong>{month.format(new Date(overview.through))}</strong><span>Through {shortDate.format(new Date(overview.through))}</span></div>
            <div><strong>{money(overview.previousCents)}</strong>
              {!partial && <span>{difference === 0 ? 'Same total so far' : `${money(Math.abs(difference))} ${difference < 0 ? 'less' : 'more'} so far`}</span>}
            </div>
          </div>
        </>}
      </section>

      <section className="home-activity" aria-labelledby="home-activity-title">
        <header><h2 id="home-activity-title">Recent activity</h2><Link to={expensesPath}>View all</Link></header>
        {overview && (overview.recent.length ? <ul>
          {overview.recent.map(row => {
            const odometer = numberValue(row.odometer)
            const icon = row.type === 'Fuel' ? 'fuel' : row.type === 'Upgrade' ? 'upgrade' : row.type === 'Tax' ? 'tax' : 'tool'
            return <li key={row.type + ':' + row.id}><button type="button" onClick={() => setSelected(row)}>
              <span className={`home-activity-icon home-activity-${row.type.toLowerCase()}`}><Icon name={icon}/></span>
              <span className="home-activity-copy"><strong>{row.description || row.type}</strong>
                <small>{shortDate.format(new Date(row.calendarDate))}{odometer !== null && ` · ${reading.format(odometer)} ${unit}`}</small>
              </span>
              <strong className="home-activity-cost">{money(row.cents)}</strong><Icon name="chevron"/>
            </button></li>
          })}
        </ul> : <p className="home-card home-note">{partial ? 'No activity in the available categories.' : 'No activity yet.'}</p>)}
      </section>

      {saved && <p className="home-save-status" role="status">Expense saved.</p>}
    </div>
    {!editing && <button className="home-add" ref={addButton} onClick={() => { setSaved(false); setEditing(true) }}>
      <Icon name="plus"/> Add expense
    </button>}
    {editing && <ExpenseForm ios={ios} modal url={expenseUrl(vehicle.id)} close={finishEditing} saved={() => { setSaved(true); finishEditing() }}/>}
    {selected && <ExpenseDetail row={selected} unit={unit} close={() => setSelected(null)}/>}
  </main>
}
