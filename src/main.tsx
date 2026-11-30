import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { fetchVehicles, type Vehicle } from './vehicles'
import { BrowserRouter, Link, useLocation } from 'react-router-dom'
import { Expenses } from './Expenses'
import { Home } from './Home'
import { Statistics } from './Statistics'
import { useExpenseHistory } from './expenseHistory'
import { VehiclePanel } from './VehiclePanel'
import { Icon } from './Icon'
import './theme.css'
import './style.css'

const vehicleRoute = /^\/vehicles\/([1-9]\d*)\/(home|expenses|stats)$/

function Brand() {
  return <div className="masthead"><Link to="/" aria-label="Wrench garage">
    <img src="/icons/wrench-192.png" alt="" width="32" height="32"/>
    Wrench</Link>
  </div>
}

const navigationIcons = {
  Home: 'home',
  Expenses: 'receipt',
  Stats: 'stats',
  Maintenance: 'tool'
} as const

function NavigationLabel({ label }: { label: keyof typeof navigationIcons }) {
  return <>
    <span className="bottom-nav-icon"><Icon name={navigationIcons[label]}/></span>
    <span>{label}</span>
  </>
}

function BottomNavigation({ vehicleId, active, expensesSearch }: { vehicleId: number, active: string, expensesSearch: string }) {
  const vehiclePath = `/vehicles/${vehicleId}`
  return <nav className="bottom-nav" aria-label="Main navigation">
    <div className="bottom-nav-items">
      <Link to={vehiclePath + '/home'} aria-current={active === 'home' ? 'page' : undefined}><NavigationLabel label="Home"/></Link>
      <Link to={vehiclePath + '/expenses' + expensesSearch} aria-current={active === 'expenses' ? 'page' : undefined}><NavigationLabel label="Expenses"/></Link>
      <Link to={vehiclePath + '/stats'} aria-current={active === 'stats' ? 'page' : undefined}><NavigationLabel label="Stats"/></Link>
      <button type="button" disabled><NavigationLabel label="Maintenance"/></button>
    </div>
  </nav>
}

function Card({ vehicle: v }: { vehicle: Vehicle }) {
  const [failed, setFailed] = useState(false)
  return <li className="vehicle"><Link to={`/vehicles/${v.id}/home`}>
    <div className="vehicle-media">{v.photoUrl && !failed
      ? <img className="vehicle-photo" src={v.photoUrl} loading="lazy" alt="" onError={() => setFailed(true)}/>
      : <div className="placeholder"><Icon name={v.isElectric ? 'electricCar' : 'car'}/></div>}</div>
    <div className="vehicle-copy"><strong>{v.make} {v.model}</strong><p>{v.year} {v.licensePlate && <code>{v.licensePlate}</code>} {v.isElectric && 'Electric'}</p></div>
    <span className="chevron"><Icon name="chevron"/></span></Link></li>
}

function Garage({ vehicles, showSold, selectSold }: {
  vehicles: Vehicle[], showSold: boolean, selectSold: (value: boolean) => void
}) {
  const sold = vehicles.filter(v => v.soldDate?.trim())
  const owned = vehicles.filter(v => !v.soldDate?.trim())
  return <main className="garage"><header><h1>My vehicles</h1></header>
    {vehicles.length === 0 ? <p>Add a vehicle in LubeLogger to get started</p> : <>
      {sold.length > 0 && <div className="garage-segments" role="group" aria-label="Vehicles">
        <button aria-pressed={!showSold} onClick={() => selectSold(false)}>Owned <small>{owned.length}</small></button>
        <button aria-pressed={showSold} onClick={() => selectSold(true)}>Sold <small>{sold.length}</small></button>
      </div>}
      {!sold.length && <h2 className="section-title">Your garage <small>{owned.length} {owned.length === 1 ? 'vehicle' : 'vehicles'}</small></h2>}
      <ul className="garage-list">{(showSold && sold.length ? sold : owned).map(v => <Card key={v.id} vehicle={v}/>)}</ul>
      {!showSold && !owned.length && <p>No owned vehicles.</p>}
    </>}
  </main>
}

function usePageScroll(positions: Map<string, number>, route: string | null, ready: boolean) {
  useLayoutEffect(() => {
    if (route === null) return
    window.scrollTo(0, ready ? positions.get(route) ?? 0 : 0)
    // A loading screen cannot reach an offset saved against a longer list.
    if (!ready) return
    const remember = () => positions.set(route, window.scrollY)
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [positions, route, ready])
}

function VehicleScreens({ vehicle, active, search, scrollPositions }: {
  vehicle: Vehicle, active: string, search: string, scrollPositions: Map<string, number>
}) {
  const { pathname } = useLocation()
  const history = useExpenseHistory(vehicle.id)
  const [visitedHome, setVisitedHome] = useState(active === 'home')
  const [visitedStats, setVisitedStats] = useState(active === 'stats')
  const statsScroll = useRef(new Map<string, number>())
  const [visitedExpenses, setVisitedExpenses] = useState(active === 'expenses')
  const [expensesSearch, setExpensesSearch] = useState(active === 'expenses' ? search : '')
  useLayoutEffect(() => {
    if (active === 'home') setVisitedHome(true)
    if (active === 'stats') setVisitedStats(true)
    if (active === 'expenses') {
      setVisitedExpenses(true)
      setExpensesSearch(search)
    }
  }, [active, search])

  usePageScroll(active === 'stats' ? statsScroll.current : scrollPositions, pathname + search, history.history !== null || history.error)

  return <>
    <VehiclePanel title={active === 'stats' ? 'Statistics' : active === 'home' ? 'Home' : 'Expenses'} vehicle={vehicle}
      refreshExpenses={history.refresh}>
      {(visitedHome || active === 'home') && <div hidden={active !== 'home'}>
        <Home vehicle={vehicle} expenses={history}/>
      </div>}
      {(visitedExpenses || active === 'expenses') && <div hidden={active !== 'expenses'}>
        <Expenses vehicle={vehicle} expenses={history} search={active === 'expenses' ? search : expensesSearch}/>
      </div>}
      {(visitedStats || active === 'stats') && <div hidden={active !== 'stats'}>
        <Statistics vehicle={vehicle} expenses={history}/>
      </div>}
    </VehiclePanel>
    <BottomNavigation vehicleId={vehicle.id} active={active} expensesSearch={expensesSearch}/>
  </>
}

function App() {
  const location = useLocation()
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null)
  const [showSold, selectSold] = useState(false)
  const scrollPositions = useRef(new Map<string, number>())
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetchVehicles(controller.signal).then(rows => {
      if (!controller.signal.aborted) setVehicles(rows)
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load the garage.')
    })
    return () => controller.abort()
  }, [attempt])
  const match = vehicleRoute.exec(location.pathname)
  useLayoutEffect(() => {
    const previous = history.scrollRestoration
    history.scrollRestoration = 'manual'
    return () => { history.scrollRestoration = previous }
  }, [])
  const vehicle = vehicles && match ? vehicles.find(v => v.id === Number(match[1])) : null
  usePageScroll(scrollPositions.current, vehicle ? null : match ? location.pathname : '/', Boolean(vehicles))

  if (vehicles && match) {
    if (!vehicle) return <main><h1>Vehicle unavailable</h1><Link to="/">Back to garage</Link></main>
    return <VehicleScreens key={vehicle.id} vehicle={vehicle} active={match[2]} search={location.search}
      scrollPositions={scrollPositions.current}/>
  }
  if (vehicles) return <><Brand/><Garage vehicles={vehicles} showSold={showSold} selectSold={selectSold}/></>
  return <><Brand/><main className="garage"><h1>My vehicles</h1>{error ? <>
    <p role="alert">{error}</p>
    <button onClick={() => { setError(''); setAttempt(attempt + 1) }}>Retry</button>
  </> : <p role="status">Loading vehicles…</p>}</main></>
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><App/></BrowserRouter>)
