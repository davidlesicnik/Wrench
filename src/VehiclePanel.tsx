import { useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ExpenseForm } from './ExpenseForm'
import { Icon } from './Icon'
import { expenseUrl } from './expenseHistory'
import type { Vehicle } from './vehicles'

export function VehiclePanel({ title, vehicle, refreshExpenses, children }: {
  title: string
  vehicle: Vehicle
  refreshExpenses: () => void
  children: ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  const addButton = useRef<HTMLButtonElement>(null)

  function finishEditing() {
    setEditing(false)
    refreshExpenses()
    requestAnimationFrame(() => addButton.current?.focus({ preventScroll: true }))
  }

  return <main className="vehicle-panel">
    <header className="panel-header">
      <Link to="/" className="panel-back" aria-label="My vehicles"><Icon name="back"/></Link>
      <div><h1>{title}</h1><p>{vehicle.year} {vehicle.make} {vehicle.model}</p></div>
    </header>
    {saved && <p className="panel-save-status" role="status">Expense saved.</p>}
    {children}
    {!editing && <button className="panel-add" ref={addButton} onClick={() => { setSaved(false); setEditing(true) }}>
      <Icon name="plus"/> Add expense
    </button>}
    {editing && <ExpenseForm url={expenseUrl(vehicle.id)} close={finishEditing} saved={() => {
      setSaved(true)
      finishEditing()
    }}/>}
  </main>
}
