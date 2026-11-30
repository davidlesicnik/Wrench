import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { fetchVehicles, type Vehicle } from './vehicles'
import { BrowserRouter, Link, useLocation, useNavigate } from 'react-router-dom'
import { Expenses } from './Expenses'
import { Home } from './Home'
import { Statistics } from './Statistics'
import { useExpenseHistory } from './expenseHistory'
import { VehiclePanel } from './VehiclePanel'
import { Icon } from './Icon'
import { hapticsEnabled, playHaptic, playSelectionTick, setHapticsEnabled } from './haptics'
import { Switch } from './Switch'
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
  const tabs = [
    { route: 'home', label: 'Home', href: vehiclePath + '/home' },
    { route: 'expenses', label: 'Expenses', href: vehiclePath + '/expenses' + expensesSearch },
    { route: 'stats', label: 'Stats', href: vehiclePath + '/stats' }
  ] as const
  const selected = tabs.findIndex(tab => tab.route === active)
  const navigate = useNavigate()
  const drag = useRef<{ id: number; startX: number; tabWidth: number; detent: number; lastFeedback: number } | null>(null)
  const [pressing, setPressing] = useState(false)
  const [dragOffset, setDragOffset] = useState<number | null>(null)

  function offsetAt(clientX: number, gesture: NonNullable<typeof drag.current>) {
    const offset = selected * 100 + (clientX - gesture.startX) / gesture.tabWidth * 100
    return Math.min((tabs.length - 1) * 100, Math.max(0, offset))
  }

  function resetPress() {
    drag.current = null
    setDragOffset(null)
    setPressing(false)
  }

  return <nav className="bottom-nav" aria-label="Main navigation">
    <div className="bottom-nav-items" data-pressing={pressing}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return
        const tab = event.target.closest('a')
        if (!tab) return
        setPressing(true)
        if (tab.getAttribute('aria-current') === 'page') {
          drag.current = {
            id: event.pointerId, startX: event.clientX, tabWidth: tab.getBoundingClientRect().width,
            detent: selected, lastFeedback: selected
          }
        }
      }}
      onPointerMove={event => {
        const gesture = drag.current
        if (!gesture || gesture.id !== event.pointerId) return
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
          if (Math.abs(event.clientX - gesture.startX) < 6) return
          // Capture the release on the tray so a drag cannot also activate a link.
          event.currentTarget.setPointerCapture(event.pointerId)
        }
        const offset = offsetAt(event.clientX, gesture)
        const detent = Math.round(offset / 100)
        if (gesture.detent !== detent) {
          gesture.detent = detent
          if (playSelectionTick()) gesture.lastFeedback = detent
        }
        setDragOffset(offset)
      }}
      onPointerUp={event => {
        const gesture = drag.current
        if (gesture?.id === event.pointerId && event.currentTarget.hasPointerCapture(event.pointerId)) {
          const destination = Math.round(offsetAt(event.clientX, gesture) / 100)
          if (destination !== selected) {
            if (destination !== gesture.lastFeedback) playHaptic('selection')
            navigate(tabs[destination].href)
          }
        }
        if (event.isPrimary) resetPress()
      }}
      onPointerCancel={event => { if (event.isPrimary) resetPress() }}
      onPointerLeave={event => {
        if (event.isPrimary && !event.currentTarget.hasPointerCapture(event.pointerId)) resetPress()
      }}
      onLostPointerCapture={event => { if (event.target === event.currentTarget) resetPress() }}>
      <span className="bottom-nav-lens" aria-hidden="true" style={{
        transform: `translateX(${dragOffset ?? selected * 100}%)`,
        transition: dragOffset === null ? undefined : 'none'
      }}/>
      {tabs.map(tab => <Link key={tab.route} to={tab.href} draggable={false}
        onClick={event => {
          if (active !== tab.route && event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
            playHaptic('selection')
          }
        }}
        aria-current={active === tab.route ? 'page' : undefined}><NavigationLabel label={tab.label}/></Link>)}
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
  const chooseSegment = (sold: boolean) => {
    if (sold !== showSold) playHaptic('selection')
    selectSold(sold)
  }
  return <main className="garage"><header><h1>My vehicles</h1></header>
    {vehicles.length === 0 ? <p>Add a vehicle in LubeLogger to get started</p> : <>
      {sold.length > 0 && <div className="garage-segments" role="group" aria-label="Vehicles">
        <button aria-pressed={!showSold} onClick={() => chooseSegment(false)}>Owned <small>{owned.length}</small></button>
        <button aria-pressed={showSold} onClick={() => chooseSegment(true)}>Sold <small>{sold.length}</small></button>
      </div>}
      {!sold.length && <h2 className="section-title">Your garage <small>{owned.length} {owned.length === 1 ? 'vehicle' : 'vehicles'}</small></h2>}
      <ul className="garage-list">{(showSold && sold.length ? sold : owned).map(v => <Card key={v.id} vehicle={v}/>)}</ul>
      {!showSold && !owned.length && <p>No owned vehicles.</p>}
    </>}
    {typeof navigator.vibrate === 'function' && <div className="garage-preferences">
      <Switch label="Haptic feedback" defaultChecked={hapticsEnabled()} onChange={setHapticsEnabled}/>
    </div>}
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
