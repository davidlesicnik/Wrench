import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { fetchVehicles, type Vehicle } from './vehicles'
import { BrowserRouter, Link, useLocation } from 'react-router-dom'
import { Expenses } from './Expenses'
import { Home } from './Home'
import { Icon } from './Icon'
import './theme.css'
import './style.css'

// iPadOS can request desktop pages and identify itself as a touch-enabled Mac.
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const deviceLayout = isIOS ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop'

const layoutKey = 'wrench.platform-theme'
type Layout = 'auto' | 'ios' | 'android'

function readLayout(): Layout {
  try {
    const saved = localStorage.getItem(layoutKey)
    if (saved === 'ios' || saved === 'android') return saved
  } catch { /* Storage may be disabled. */ }
  return 'auto'
}

const initialLayout = readLayout()
const vehicleRoute = /^\/vehicles\/([1-9]\d*)\/(home|expenses)$/
function applyLayout(layout: Layout) {
  document.documentElement.dataset.platform = layout === 'auto' ? deviceLayout : layout
}
applyLayout(initialLayout)

function LayoutPicker({ layout, selectLayout }: { layout: Layout, selectLayout: (value: Layout) => void }) {
  return <label className="layout-picker"><span>Garage layout</span>
    <select value={layout} onChange={event => selectLayout(event.target.value as Layout)}>
      <option value="auto">Auto</option>
      <option value="ios">iOS</option>
      <option value="android">Android</option>
    </select>
  </label>
}

function Brand({ layoutPicker }: { layoutPicker: ReactNode }) {
  return <div className="masthead"><Link to="/" aria-label="Wrench garage">
    <img src="/icons/wrench-192.png" alt="" width="32" height="32"/>
    Wrench</Link>
    {layoutPicker}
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

function BottomNavigation({ vehicleId, active }: { vehicleId: number, active: string }) {
  const vehiclePath = `/vehicles/${vehicleId}`
  return <nav className="bottom-nav" aria-label="Main navigation">
    <div className="bottom-nav-items">
      <Link to={vehiclePath + '/home'} aria-current={active === 'home' ? 'page' : undefined}><NavigationLabel label="Home"/></Link>
      <Link to={vehiclePath + '/expenses'} aria-current={active === 'expenses' ? 'page' : undefined}><NavigationLabel label="Expenses"/></Link>
      <button type="button" disabled><NavigationLabel label="Stats"/></button>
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

function Garage({ vehicles, ios }: { vehicles: Vehicle[], ios: boolean }) {
  const [showSold, setShowSold] = useState(false)
  const sold = vehicles.filter(v => v.soldDate?.trim())
  const owned = vehicles.filter(v => !v.soldDate?.trim())
  return <main><header><h1>My vehicles</h1></header>
    {vehicles.length === 0 ? <p>Add a vehicle in LubeLogger to get started</p> : <>
      {ios && sold.length > 0 && <div className="garage-segments" role="group" aria-label="Vehicles">
        <button aria-pressed={!showSold} onClick={() => setShowSold(false)}>Owned <small>{owned.length}</small></button>
        <button aria-pressed={showSold} onClick={() => setShowSold(true)}>Sold <small>{sold.length}</small></button>
      </div>}
      {(!ios || !sold.length) && <h2 className="section-title">Your garage <small>{owned.length} {owned.length === 1 ? 'vehicle' : 'vehicles'}</small></h2>}
      <ul className="garage-list">{(ios && showSold ? sold : owned).map(v => <Card key={v.id} vehicle={v}/>)}</ul>
      {!ios && sold.length > 0 && <details><summary>Sold vehicles <small>{sold.length}</small></summary>
        <ul className="garage-list">{sold.map(v => <Card key={v.id} vehicle={v}/>)}</ul></details>}
    </>}
  </main>
}


function App({ ios }: { ios: boolean }) {
  const location = useLocation()
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null)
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
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname, location.search])
  const match = vehicleRoute.exec(location.pathname)
  if (vehicles && match) {
    const vehicle = vehicles.find(v => v.id === Number(match[1]))
    if (!vehicle) return <main><h1>Vehicle unavailable</h1><Link to="/">Back to garage</Link></main>
    return <>
      {match[2] === 'home' ? <Home key={vehicle.id} vehicle={vehicle}/> : <Expenses key={vehicle.id} vehicle={vehicle}/>}
      <BottomNavigation vehicleId={vehicle.id} active={match[2]}/>
    </>
  }
  if (vehicles) return <Garage vehicles={vehicles} ios={ios}/>
  return <main><h1>My vehicles</h1>{error ? <>
    <p role="alert">{error}</p>
    <button onClick={() => { setError(''); setAttempt(attempt + 1) }}>Retry</button>
  </> : <p role="status">Loading vehicles…</p>}</main>
}

function Wrench() {
  const inVehicle = vehicleRoute.test(useLocation().pathname)
  const [layout, setLayout] = useState(initialLayout)
  function selectLayout(value: Layout) {
    applyLayout(value)
    setLayout(value)
    try {
      if (value === 'auto') localStorage.removeItem(layoutKey)
      else localStorage.setItem(layoutKey, value)
    } catch { /* Keep the selection for this session. */ }
  }
  const ios = (layout === 'auto' ? deviceLayout : layout) === 'ios'
  const layoutPicker = <LayoutPicker layout={layout} selectLayout={selectLayout}/>
  return <>{!inVehicle && <Brand layoutPicker={layoutPicker}/>}
    <App ios={ios}/></>
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><Wrench/></BrowserRouter>)
