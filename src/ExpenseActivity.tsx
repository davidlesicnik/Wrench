import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { formatExpenseAmount, numberValue, type LoadedExpense } from './expenseHistory'
import { Icon } from './Icon'
import { playHaptic } from './haptics'
import { usePanelSheet } from './usePanelSheet'

const expenseIcons = { Fuel: 'fuel', Service: 'tool', Repair: 'repair', Upgrade: 'upgrade', Tax: 'receipt' } as const

const reading = new Intl.NumberFormat()
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
const longDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

function expenseDate(row: LoadedExpense, formatter: Intl.DateTimeFormat) {
  return row.calendarDate ? formatter.format(new Date(row.calendarDate)) : row.date || 'Unknown date'
}

function ExpenseDetail({ row, unit, close }: { row: LoadedExpense, unit: string, close: () => void }) {
  const { dialog, swipe, dismiss } = usePanelSheet(() => {
    playHaptic('impact')
    dismiss(close)
  })
  const odometer = numberValue(row.odometer)
  useEffect(() => {
    const sheet = dialog.current!
    sheet.showModal()
    return () => sheet.close()
  }, [])
  return <dialog className="panel-dialog expense-detail" ref={dialog} aria-labelledby="expense-detail-title" onCancel={event => {
    event.preventDefault()
    dismiss(close)
  }}>
    <header className="sheet-swipe-area" {...swipe}><h2 id="expense-detail-title">{row.description || row.type}</h2>
      <button type="button" className="secondary" onClick={() => dismiss(close)}>Close</button>
    </header>
    <p>{row.type} · {expenseDate(row, longDate)}</p>
    <p><strong>{formatExpenseAmount(row.cents)}</strong>{odometer !== null && <> · {reading.format(odometer)} {unit}</>}</p>
    {row.notes && <p className="expense-notes">{row.notes}</p>}
  </dialog>
}

export function ExpenseActivity({ rows, unit, showNotes = false }: {
  rows: LoadedExpense[]
  unit: string
  showNotes?: boolean
}) {
  const { key } = useLocation()
  const [selected, setSelected] = useState<{ row: LoadedExpense, trigger: HTMLButtonElement } | null>(null)
  useEffect(() => setSelected(null), [key])

  function closeDetail() {
    if (!selected) return
    const { trigger } = selected
    setSelected(null)
    requestAnimationFrame(() => trigger.focus({ preventScroll: true }))
  }
  return <>
    <ul className="expense-activity">{rows.map(row => {
      const odometer = numberValue(row.odometer)
      const icon = expenseIcons[row.type as keyof typeof expenseIcons] ?? 'receipt'
      return <li key={row.type + ':' + row.id}><button type="button" onClick={event => setSelected({ row, trigger: event.currentTarget })}>
        <span className={`expense-icon expense-icon-${row.type.toLowerCase()}`}><Icon name={icon}/></span>
        <span className="expense-copy">
          <strong>{row.description || row.type}</strong>
          <small>{row.pendingConfirmation && 'Upload unconfirmed · '}{expenseDate(row, showNotes ? longDate : shortDate)}{odometer !== null && ` · ${reading.format(odometer)} ${unit}`}</small>
          {showNotes && row.notes && <span className="expense-notes">{row.notes}</span>}
        </span>
        <strong className="expense-cost">{formatExpenseAmount(row.cents)}</strong><Icon name="chevron"/>
      </button></li>
    })}</ul>
    {selected && <ExpenseDetail row={selected.row} unit={unit} close={closeDetail}/>}
  </>
}
