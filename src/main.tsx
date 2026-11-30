import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { fetchVehicles, type Vehicle } from './vehicles'
import { BrowserRouter, Link, useLocation } from 'react-router-dom'
import { Expenses } from './Expenses'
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
const expenseRoute = /^\/vehicles\/(\d+)\/expenses$/
function applyTheme(theme: Theme) {
  document.documentElement.dataset.platform = theme === 'auto' ? deviceTheme : theme
}
applyTheme(initialTheme)

function Brand({ theme, selectTheme, ios }: { theme: Theme, selectTheme: (value: Theme) => void, ios: boolean }) {
  const inVehicle = expenseRoute.test(useLocation().pathname)
  return <div className="masthead">{ios && inVehicle ? <Link className="back-link" to="/">‹ My vehicles</Link> : <Link to="/" aria-label="Wrench garage">
    <svg viewBox="0 0 32 32" aria-hidden="true"><path d="m6 7 4 15 6-9 4 9L27 7" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round"/></svg>
    Wrench</Link>}
    <label className="theme-picker">Theme
      <select value={theme} onChange={event => selectTheme(event.target.value as Theme)}>
        <option value="auto">Auto</option>
        <option value="ios">iOS</option>
        <option value="android">Android</option>
      </select>
    </label>
  </div>
}

function BottomNavigation() {
  const { pathname } = useLocation()
  const expensePath = expenseRoute.test(pathname) ? pathname : '/garage'
  return <nav className="bottom-nav" aria-label="Main navigation">
    <div className="bottom-nav-items">
      <button type="button" disabled>Home</button>
      <Link to={expensePath} aria-current={pathname === expensePath ? 'page' : undefined}>Expenses</Link>
      <button type="button" disabled>Stats</button>
      <button type="button" disabled>Maintenance</button>
    </div>
  </nav>
}

function Card({ vehicle: v }: { vehicle: Vehicle }) {
  const [failed, setFailed] = useState(false)
  return <li className="vehicle"><Link to={`/vehicles/${v.id}/expenses`}>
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
  const match = expenseRoute.exec(location.pathname)
  if (vehicles && match) {
    const vehicle = vehicles.find(v => v.id === Number(match[1]))
    return vehicle ? <Expenses key={vehicle.id} vehicle={vehicle} ios={ios}/> : <main><h1>Vehicle unavailable</h1><a href="/">Back to garage</a></main>
  }
  if (vehicles) return <Garage vehicles={vehicles} ios={ios}/>
  return <main><h1>My vehicles</h1>{error ? <>
    <p role="alert">{error}</p>
    <button onClick={() => { setError(''); setAttempt(attempt + 1) }}>Retry</button>
  </> : <p role="status">Loading vehicles…</p>}</main>
}

function Wrench() {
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
  return <><Brand theme={theme} selectTheme={selectTheme} ios={ios}/><App ios={ios}/><BottomNavigation/></>
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><Wrench/></BrowserRouter>)
