import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { fetchVehicles, type Vehicle } from './vehicles'
import { BrowserRouter, Link, useLocation } from 'react-router-dom'
import { Expenses } from './Expenses'
import { Home } from './Home'
import './style.css'

// iPadOS can request desktop pages and identify itself as a touch-enabled Mac.
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const deviceTheme = isIOS ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop'

const themeKey = 'wrench.platform-theme'
type Theme = 'auto' | 'ios' | 'android'

function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(themeKey)
    if (saved === 'ios' || saved === 'android') return saved
  } catch { /* Storage may be disabled. */ }
  return 'auto'
}

const initialTheme = readTheme()
const vehicleRoute = /^\/vehicles\/([1-9]\d*)\/(home|expenses)$/
function applyTheme(theme: Theme) {
  document.documentElement.dataset.platform = theme === 'auto' ? deviceTheme : theme
}
applyTheme(initialTheme)

function ThemePicker({ theme, selectTheme }: { theme: Theme, selectTheme: (value: Theme) => void }) {
  return <label className="theme-picker"><span>Theme</span>
    <select value={theme} onChange={event => selectTheme(event.target.value as Theme)}>
      <option value="auto">Auto</option>
      <option value="ios">iOS</option>
      <option value="android">Android</option>
    </select>
  </label>
}

function Brand({ themePicker, ios }: { themePicker: ReactNode, ios: boolean }) {
  const inVehicle = vehicleRoute.test(useLocation().pathname)
  return <div className="masthead">{ios && inVehicle ? <Link className="back-link" to="/">‹ My vehicles</Link> : <Link to="/" aria-label="Wrench garage">
    <svg viewBox="0 0 32 32" aria-hidden="true"><path d="m6 7 4 15 6-9 4 9L27 7" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round"/></svg>
    Wrench</Link>}
    {themePicker}
  </div>
}

const navigationIcons = {
  Home: 'm3 10 9-7 9 7 M5 9v11h5v-6h4v6h5V9',
  Expenses: 'M6 3l2 2 2-2 2 2 2-2 2 2 2-2v18l-2-2-2 2-2-2-2 2-2-2-2 2z M9 9h6 M9 13h6',
  Stats: 'M4 4v16h16 M8 16v-4 M13 16V8 M18 16V5',
  Maintenance: 'M21 7a5 5 0 0 1-6.8 4.7l-7.9 8a2.1 2.1 0 1 1-3-3l8-7.9A5 5 0 0 1 17 2l-3 3 1 3 3 1 3-3z'
}

function NavigationLabel({ label }: { label: keyof typeof navigationIcons }) {
  return <>
    <span className="bottom-nav-icon" aria-hidden="true">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={navigationIcons[label]}/>
      </svg>
    </span>
    <span>{label}</span>
  </>
}

function BottomNavigation() {
  const { pathname } = useLocation()
  const vehicle = vehicleRoute.exec(pathname)
  const homePath = vehicle && `/vehicles/${vehicle[1]}/home`
  const expensePath = vehicle ? `/vehicles/${vehicle[1]}/expenses` : '/garage'
  return <nav className="bottom-nav" aria-label="Main navigation">
    <div className="bottom-nav-items">
      {homePath ? <Link to={homePath} aria-current={pathname === homePath ? 'page' : undefined}><NavigationLabel label="Home"/></Link>
        : <button type="button" disabled><NavigationLabel label="Home"/></button>}
      <Link to={expensePath} aria-current={pathname === expensePath ? 'page' : undefined}><NavigationLabel label="Expenses"/></Link>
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
      : <div className="placeholder" aria-hidden="true"><svg viewBox="0 0 120 52" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 34v-7l12-3 14-13q3-3 10-3h23q6 0 12 5l12 10 13 4q4 1 4 6v4H99m-17 0H41m-17 0H12m18-15h55M51 11l-4 11m16-11 5 11"/>
          <circle cx="32" cy="36" r="7"/><circle cx="91" cy="36" r="7"/>
        </svg></div>}</div>
    <div className="vehicle-copy"><strong>{v.make} {v.model}</strong><p>{v.year} {v.licensePlate && <code>{v.licensePlate}</code>} {v.isElectric && 'Electric'}</p></div>
    <span className="chevron" aria-hidden="true">›</span></Link></li>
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


function App({ ios, themePicker }: { ios: boolean, themePicker: ReactNode }) {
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
    return match[2] === 'home' ? <Home key={vehicle.id} vehicle={vehicle} ios={ios} themePicker={themePicker}/>
      : <Expenses key={vehicle.id} vehicle={vehicle} ios={ios}/>
  }
  if (vehicles) return <Garage vehicles={vehicles} ios={ios}/>
  return <main><h1>My vehicles</h1>{error ? <>
    <p role="alert">{error}</p>
    <button onClick={() => { setError(''); setAttempt(attempt + 1) }}>Retry</button>
  </> : <p role="status">Loading vehicles…</p>}</main>
}

function Wrench() {
  const isHome = vehicleRoute.exec(useLocation().pathname)?.[2] === 'home'
  const [theme, setTheme] = useState(initialTheme)
  function selectTheme(value: Theme) {
    applyTheme(value)
    setTheme(value)
    try {
      if (value === 'auto') localStorage.removeItem(themeKey)
      else localStorage.setItem(themeKey, value)
    } catch { /* Keep the selection for this session. */ }
  }
  const ios = (theme === 'auto' ? deviceTheme : theme) === 'ios'
  const themePicker = <ThemePicker theme={theme} selectTheme={selectTheme}/>
  return <>{!isHome && <Brand themePicker={themePicker} ios={ios}/>}
    <App ios={ios} themePicker={themePicker}/><BottomNavigation/></>
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><Wrench/></BrowserRouter>)
