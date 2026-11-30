import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExpenseActivity } from './ExpenseActivity'
import { Icon } from './Icon'
import { VehiclePanel } from './VehiclePanel'
import { formatExpenseAmount as money, todayDate, useExpenseHistory } from './expenseHistory'
import { fuelConsumption, homeOverview, nextMaintenance } from './homeOverview'
import { odometerUnit, type Vehicle } from './vehicles'

const reading = new Intl.NumberFormat()
const consumption = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const month = new Intl.DateTimeFormat(undefined, { month: 'long', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
const longDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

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

export function Home({ vehicle }: { vehicle: Vehicle }) {
  const { history, error, refresh } = useExpenseHistory(vehicle.id)
  const reminders = useReminders(vehicle.id)
  const today = todayDate()
  const expensesPath = `/vehicles/${vehicle.id}/expenses`
  const overview = history && !error ? homeOverview(history.rows, today) : null
  const mileage = overview?.mileage
  const unit = odometerUnit(vehicle)
  const fuelUnit = `${vehicle.isElectric ? 'kWh' : 'L'}/${vehicle.useHours ? 'h' : '100 ' + unit}`
  const fuelAvailable = overview && !history?.missing.includes('Fuel')
  const fuel = fuelAvailable ? fuelConsumption(overview.recorded, vehicle.useHours ? 1 : 100) : null
  const reminder = reminders.rows && nextMaintenance(reminders.rows, mileage?.value ?? null)
  const partial = Boolean(history?.missing.length)
  const difference = overview ? overview.fuelCents + overview.otherCents - overview.previousCents : 0

  return <VehiclePanel title="Home" vehicle={vehicle} refreshExpenses={refresh}>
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

      <section className="panel-card" aria-labelledby="home-maintenance-title">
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

      <section className="panel-card" aria-labelledby="home-fuel-title">
        <h2 id="home-fuel-title" className="home-icon-title"><Icon name="fuel"/> {vehicle.isElectric ? 'Energy consumption' : 'Fuel consumption'}</h2>
        <div className="home-pair home-fuel-values">
          {([['Average', fuel?.average], ['Latest', fuel?.latest]] as const).map(([label, value]) => <div key={label}>
            <span>{label}</span><strong>{value == null ? '—' : consumption.format(value)}</strong><span>{fuelUnit}</span>
          </div>)}
        </div>
        {fuel && fuel.latest === null && <p className="home-note">Consumption appears after consecutive full {vehicle.isElectric ? 'charges' : 'fill-ups'}.</p>}
      </section>

      <section className="panel-card home-spending" aria-labelledby="home-spending-title">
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
        {overview && (overview.recent.length ? <ExpenseActivity rows={overview.recent} unit={unit}/>
          : <p className="panel-card home-note">{partial ? 'No activity in the available categories.' : 'No activity yet.'}</p>)}
      </section>
    </div>
  </VehiclePanel>
}
