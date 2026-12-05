import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ExpenseForm } from './ExpenseForm'
import { Icon } from './Icon'
import { playHaptic } from './haptics'
import { expenseUrl } from './expenseHistory'
import type { ExpenseInput } from './offlineEntries'
import { odometerUnit, type Vehicle } from './vehicles'

export function VehiclePanel({ title, vehicle, refreshExpenses, addReminder, headerContent, enqueueExpense, animateEntrance, children }: {
  title: string
  vehicle: Vehicle
  refreshExpenses: () => void
  addReminder?: () => void
  enqueueExpense?: (body: ExpenseInput) => Promise<void>
  headerContent?: ReactNode
  animateEntrance: boolean
  children: ReactNode
}) {
  const { key } = useLocation()
  const [editor, setEditor] = useState<symbol | null>(null)
  const activeEditor = useRef<symbol | null>(null)
  const focusFrame = useRef(0)
  const [saved, setSaved] = useState(false)
  const [compact, setCompact] = useState(false)
  const addButton = useRef<HTMLButtonElement>(null)
  const toolbar = useRef<HTMLElement>(null)
  const heading = useRef<HTMLDivElement>(null)

  const customHeader = headerContent !== undefined
  useLayoutEffect(() => {
    if (customHeader) return
    const titleElement = heading.current!.querySelector('h1')!
    const updateTitle = () => setCompact(
      titleElement.getBoundingClientRect().bottom <= toolbar.current!.getBoundingClientRect().bottom
    )
    updateTitle()
    window.addEventListener('scroll', updateTitle, { passive: true })
    window.addEventListener('resize', updateTitle)
    return () => {
      window.removeEventListener('scroll', updateTitle)
      window.removeEventListener('resize', updateTitle)
    }
  }, [title, customHeader])

  useLayoutEffect(() => {
    setEditor(null)
    setSaved(false)
    return () => {
      activeEditor.current = null
      cancelAnimationFrame(focusFrame.current)
    }
  }, [key])

  function openEditor() {
    const instance = Symbol()
    activeEditor.current = instance
    setEditor(instance)
    setSaved(false)
  }

  function finishEditing(instance: symbol, didSave: boolean) {
    if (didSave ? !enqueueExpense : activeEditor.current === instance) refreshExpenses()
    if (activeEditor.current !== instance) return
    if (didSave) playHaptic('success')
    activeEditor.current = null
    setEditor(null)
    setSaved(didSave)
    focusFrame.current = requestAnimationFrame(() => {
      if (!activeEditor.current) addButton.current?.focus({ preventScroll: true })
    })
  }

  return <main className="vehicle-panel" data-entering={animateEntrance}>
    <header className={customHeader ? 'panel-toolbar panel-toolbar-home' : 'panel-toolbar'} ref={toolbar} data-compact={!customHeader && compact}>
      <Link to="/" className="toolbar-button" aria-label="My vehicles"><Icon name="back"/></Link>
      {headerContent ?? <span className="toolbar-title" aria-hidden="true">{title}</span>}
      <button className="toolbar-button toolbar-add" aria-label={addReminder ? "Add reminder" : "Add expense"} ref={addButton}
        onClick={event => {
          if (addReminder) {
            event.currentTarget.focus({ preventScroll: true })
            addReminder()
          } else openEditor()
        }}>
        <Icon name="plus"/>
      </button>
    </header>
    {!customHeader && <div className="panel-heading" ref={heading}>
      <h1>{title}</h1><p>{vehicle.year} {vehicle.make} {vehicle.model}</p>
    </div>}
    {saved && <p className="panel-save-status" role="status">{enqueueExpense ? "Expense saved on this device." : "Expense saved."}</p>}
    {children}
    {editor && <ExpenseForm url={expenseUrl(vehicle.id)} enqueue={enqueueExpense} unit={odometerUnit(vehicle)}
      close={() => finishEditing(editor, false)} saved={() => finishEditing(editor, true)}/>}
  </main>
}
