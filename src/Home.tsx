import { Link } from 'react-router-dom'
import { ExpenseActivity } from './ExpenseActivity'
import { Icon } from './Icon'
import { formatExpenseAmount as money, todayDate, useExpenseHistory } from './expenseHistory'
import { fuelConsumption, homeOverview } from './homeOverview'
import { consumptionUnit, odometerUnit, type Vehicle } from './vehicles'

import { workLabel, type MaintenanceData } from './maintenanceData'

const reading = new Intl.NumberFormat()
const consumption = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const month = new Intl.DateTimeFormat(undefined, { month: 'long', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
const longDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

export function Home({ vehicle, expenses, reminders }: { vehicle: Vehicle, expenses: ReturnType<typeof useExpenseHistory>, reminders: MaintenanceData }) {
  const { history, error, refresh } = expenses
  const today = todayDate()
  const expensesPath = `/vehicles/${vehicle.id}/expenses`
  const overview = history && !error ? homeOverview(history.rows, today) : null
  const mileage = overview?.mileage
  const unit = odometerUnit(vehicle)
  const fuelUnit = consumptionUnit(vehicle)
  const fuelAvailable = overview && !history?.missing.includes('Fuel')
  const fuel = fuelAvailable ? fuelConsumption(overview.recorded, vehicle.useHours ? 1 : 100) : null
  const reminder = reminders.snapshot?.rows[0]
  const remaining = reminder?.remaining ?? null
  const overdue = reminders.snapshot?.rows.filter(row => row.urgency === 3).length ?? 0
  const partial = Boolean(history?.missing.length)
  const difference = overview ? overview.fuelCents + overview.otherCents - overview.previousCents : 0

  return <div className="home-content">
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
        <h2 id="home-maintenance-title"><Link className="home-maintenance-link" to={`/vehicles/${vehicle.id}/maintenance`}>Next maintenance<Icon name="chevron"/></Link></h2>
        {overdue > 0 && <p className="maintenance-destructive">{overdue} overdue</p>}
        {[...new Set(reminders.work.map(workLabel))].map(label => <p className="home-note" key={label}>{label}</p>)}
        {reminders.error && reminders.snapshot && <p className="home-note">Showing saved reminders</p>}
        {reminders.error && !reminders.snapshot ? <p>Could not load reminders. <button className="secondary" onClick={reminders.refresh}>Retry reminders</button></p>
          : reminder ? <>
            <p className="home-reminder">{reminder.description}</p>
            <p className="home-note">{[
              reminder.dueDate && `Due ${longDate.format(new Date(reminder.dueDate))}`,
              remaining !== null
                ? (remaining < 0 ? `${reading.format(-remaining)} ${unit} overdue` : remaining === 0 ? 'Due now' : `${reading.format(remaining)} ${unit} remaining`)
                : reminder.dueOdometer !== null && `At ${reading.format(reminder.dueOdometer)} ${unit}`
            ].filter(Boolean).join(' · ')}</p>
          </> : <p className="home-note">{reminders.snapshot ? 'No scheduled maintenance' : 'Loading reminders…'}</p>}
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
        <h2 id="home-spending-title"><Link to={`${expensesPath}?through=${today}`} state={{ resetExpenseCategory: true }}>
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
        <header><h2 id="home-activity-title">Recent activity</h2><Link to={expensesPath} state={{ resetExpenseCategory: true }}>View all</Link></header>
        {overview && (overview.recent.length ? <ExpenseActivity rows={overview.recent} unit={unit}/>
          : <p className="panel-card home-note">{partial ? 'No activity in the available categories.' : 'No activity yet.'}</p>)}
      </section>
    </div>
}
