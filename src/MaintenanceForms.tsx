import { SegmentedControl } from './SegmentedControl'
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { todayDate } from './expenseHistory'
import { datePreset, whole, type Metric, type Reminder, type ReminderValues } from './reminders'
import { usePanelSheet } from './usePanelSheet'
import { playHaptic } from './haptics'
import { ExpenseForm } from './ExpenseForm'
import type { MaintenanceData, Service } from './maintenanceData'

type FinishSheet = (afterClose?: () => void) => void

export function MaintenanceSheet({ title, children, close, canDismiss, editor }: {
  title: string, children: ReactNode | ((finish: FinishSheet) => ReactNode), close: () => void, canDismiss?: () => boolean
  editor?: { save: ReactNode, discard: boolean, busy: boolean }
}) {
  const { dialog, swipe, dismiss, isClosing } = usePanelSheet(requestClose, editor ? '.editor-fields' : undefined)
  const finish: FinishSheet = (afterClose = close) => dismiss(afterClose)
  function requestClose() {
    if (!isClosing() && (canDismiss?.() ?? true)) finish()
  }
  useEffect(() => {
    const sheet = dialog.current!
    const trigger = document.activeElement as HTMLElement | null
    sheet.showModal()
    return () => {
      sheet.close()
      if (trigger?.isConnected && !document.querySelector('dialog[open]')) trigger.focus({ preventScroll: true })
    }
  }, [])
  return <dialog ref={dialog} className={`panel-dialog maintenance-sheet${editor ? ' editor-sheet reminder-editor' : ''}`}
    aria-label={editor?.discard ? 'Discard changes?' : title}
    onKeyDownCapture={event => { if (isClosing()) event.preventDefault() }}
    onCancel={event => {
      event.preventDefault()
      requestClose()
    }}>
    {editor ? <header className="editor-bar sheet-swipe-area" hidden={editor.discard} {...swipe}>
      <button type="button" className="secondary" disabled={editor.busy} onClick={requestClose}>Cancel</button>
      <h2>{title}</h2>{editor.save}
    </header> : <header className="maintenance-sheet-header sheet-swipe-area" {...swipe}>
      <h2>{title}</h2><button className="secondary" onClick={requestClose}>Close</button>
    </header>}
    {typeof children === 'function' ? children(finish) : children}
  </dialog>
}

const metrics = ['Odometer', 'Date', 'Both'] as const

export function ReminderEditor({ initial, mode, unit, data, close, saved, onSaved, local = false }: {
  local?: boolean
  initial: ReminderValues, mode: 'add' | 'edit' | 'schedule', unit: string, data: MaintenanceData,
  close: () => void, saved: (target: ReminderValues) => Promise<void>, onSaved?: (target: ReminderValues) => void
}) {
  const [metric, setMetric] = useState<Metric>(initial.metric)
  const [description, setDescription] = useState(initial.description)
  const [dueDate, setDate] = useState(mode === 'schedule' ? '' : initial.dueDate ?? todayDate())
  const [odometer, setOdometer] = useState(mode === 'schedule' ? '' : initial.dueOdometer?.toString() ?? '')
  const [notes, setNotes] = useState(initial.notes)
  const [tags, setTags] = useState(initial.tags)
  const [exact, setExact] = useState(mode !== 'add')
  const [start, setStart] = useState('')
  const [distance, setDistance] = useState('')
  const [lookup, setLookup] = useState<'idle' | 'loading' | 'done' | 'unavailable'>('idle')
  const startEdited = useRef(false)
  const [discard, setDiscard] = useState(false)
  const [error, setError] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const formId = useId()
  const keepEditing = useRef<HTMLButtonElement>(null)
  const editFocus = useRef<HTMLElement | null>(null)
  const request = data.request

  useLayoutEffect(() => {
    if (discard) keepEditing.current?.focus()
    else if (editFocus.current) {
      editFocus.current.focus({ preventScroll: true })
      editFocus.current = null
    }
  }, [discard])
  useEffect(() => {
    if (mode !== 'add' || metric === 'Date' || lookup !== 'idle') return
    setLookup('loading')
    void request('odometer').then(value => {
      if (whole(String(value)) === null) throw new Error()
      if (!startEdited.current) setStart(String(value))
      setLookup('done')
    }).catch(() => setLookup('unavailable'))
  }, [lookup, metric, mode, request])

  const origin = whole(start)
  const interval = whole(distance)
  const targetReading = exact ? whole(odometer) : origin !== null && interval !== null && interval > 0
    ? whole(String(origin + interval)) : null
  const valid = description.trim() && (metric === 'Odometer' || dueDate >= '0002-01-01') &&
    (metric === 'Date' || targetReading !== null) && (exact || metric === 'Date' || lookup !== 'loading')
  const edited = exact !== (mode !== 'add') || description !== initial.description || metric !== initial.metric || notes !== initial.notes || tags !== initial.tags ||
    dueDate !== (mode === 'schedule' ? '' : initial.dueDate ?? todayDate()) ||
    odometer !== (mode === 'schedule' ? '' : initial.dueOdometer?.toString() ?? '') || !!distance || startEdited.current
  function canDismiss() {
    if (saving.current) return false
    if (discard) setDiscard(false)
    else if (edited && !uncertain) {
      const form = document.getElementById(formId)
      const focused = document.activeElement
      editFocus.current = focused instanceof HTMLElement && focused.closest('dialog') === form?.closest('dialog')
        ? focused : form?.querySelector('input') ?? null
      setDiscard(true)
    }
    else return true
    return false
  }

  async function submit(event: FormEvent, finish: FinishSheet) {
    event.preventDefault()
    if (saving.current || !valid || uncertain) return
    if (mode === 'add' && !local && !navigator.onLine) {
      setError('Connect to LubeLogger before creating a reminder.')
      return
    }
    saving.current = true
    setBusy(true)
    setError('')
    const target = { description: description.trim(), metric, dueDate: metric === 'Odometer' ? null : dueDate,
      dueOdometer: metric === 'Date' ? null : targetReading, notes: mode === 'add' ? notes.trim() : notes, tags: mode === 'add' ? tags.trim() : tags }
    try {
      await saved(target)
      playHaptic('success')
      finish(onSaved ? () => onSaved(target) : undefined)
    } catch (cause) {
      const status = (cause as { status?: number }).status
      if (mode === 'add' && !local && (!status || status >= 500)) {
        setUncertain(true)
        setError('Could not confirm the save. Check the calendar before adding it again.')
      } else setError(cause instanceof Error ? cause.message : 'Could not save the reminder.')
      saving.current = false
      setBusy(false)
    }
  }

  const title = mode === 'add' ? 'New reminder' : mode === 'edit' ? 'Edit reminder' : 'Reschedule reminder'
  const saveLabel = mode === 'add' && !local ? 'Save reminder' : 'Save on this device'
  return <MaintenanceSheet title={title} close={close} canDismiss={canDismiss} editor={{ discard, busy,
    save: <button form={formId} aria-label={saveLabel} disabled={!valid || busy || uncertain}>{busy ? 'Saving…' : 'Save'}</button>
  }}>
    {finish => <>{discard && <div className="discard-prompt">
      <h3>Discard changes?</h3>
      <p>Your changes will be lost.</p>
      <div className="discard-actions">
        <button className="secondary" ref={keepEditing} onClick={() => setDiscard(false)}>Keep editing</button>
        <button className="discard-button" onClick={() => finish()}>Discard</button>
      </div>
    </div>}
    <form id={formId} hidden={discard} className="maintenance-sheet-body editor-fields" onSubmit={event => void submit(event, finish)}>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy || uncertain}>
        {mode !== 'schedule' && <label>Reminder<input required value={description} onChange={event => setDescription(event.target.value)} placeholder="Oil change"/></label>}
        <SegmentedControl label="Schedule" options={metrics} value={metric}
          select={setMetric} haptics={false} renderLabel={value => value === 'Odometer' ? 'Mileage' : value}/>
        {metric !== 'Odometer' && <>
          <label>Due date<input type="date" required value={dueDate} onChange={event => setDate(event.target.value)}/></label>
          {mode === 'add' && <div className="maintenance-actions">{[1, 12].map(months => <button type="button" className="secondary" key={months}
            onClick={() => setDate(datePreset(todayDate(), months))}>In 1 {months === 1 ? 'month' : 'year'}</button>)}</div>}
        </>}
        {metric !== 'Date' && <>
          <label>{exact ? `Odometer target (${unit})` : `Remind me in (${unit})`}
            <input inputMode="numeric" required value={exact ? odometer : distance}
              onChange={event => (exact ? setOdometer : setDistance)(event.target.value)}/></label>
          {mode === 'add' && !exact && <>
            <div className="maintenance-actions">
              {(/^(h|hrs?|hours?)$/i.test(unit) ? [50, 100, 250] : [5000, 10000, 15000]).map(value =>
                <button key={value} type="button" className="secondary" aria-pressed={interval === value}
                  onClick={() => setDistance(String(value))}>{value.toLocaleString()} {unit}</button>)}
            </div>
            <label>Starting reading ({unit})<input inputMode="numeric" value={start}
              onChange={event => { startEdited.current = true; setStart(event.target.value) }}/></label>
            <p className="home-note">{lookup === 'loading' ? 'Getting the recorded odometer…' :
              lookup === 'unavailable' && !startEdited.current ? 'Recorded odometer unavailable. Enter a starting reading.' :
              targetReading !== null ? `Reminder at ${targetReading.toLocaleString()} ${unit}` : 'Enter a positive distance to calculate the target.'}</p>
          </>}
          {mode === 'add' && <label className="maintenance-check"><input type="checkbox" checked={exact}
            onChange={event => setExact(event.target.checked)}/>At a specific odometer reading</label>}
        </>}
        {metric === 'Both' && <p className="home-note">Whichever comes first</p>}
        {mode !== 'schedule' && <details open={mode === 'edit' ? true : undefined}>
          <summary>Notes and tags</summary>
          <label>Notes<textarea value={notes} onChange={event => setNotes(event.target.value)}/></label>
          <label>Tags (space separated)<input value={tags} onChange={event => setTags(event.target.value)}/></label>
        </details>}
      </fieldset>
      {uncertain && <button type="button" onClick={() => { void data.refresh(); finish() }}>Check calendar</button>}
    </form></>}
  </MaintenanceSheet>
}

export function RecordService({ reminder, data, unit, close, saved }: {
  reminder: Reminder, data: MaintenanceData, unit: string, close: () => void, saved: () => void
}) {
  const [action, setAction] = useState('unchanged')
  const [relative, setRelative] = useState(false)
  return <ExpenseForm close={close} saved={saved} unit={unit} linked={{
    description: reminder.description,
    fields: <>
      <fieldset className="maintenance-service-actions">
        <legend>After recording</legend>
        {[['unchanged', 'Leave reminder unchanged'], ['schedule', 'Set next due date / mileage'], ['remove', 'Remove reminder permanently']]
          .map(([value, label]) => <label key={value} className="maintenance-check"><input type="radio" name="reminderAction" value={value}
            checked={action === value} onChange={() => setAction(value)}/>{label}</label>)}
      </fieldset>
      {action === 'schedule' && <>
        {reminder.metric !== 'Odometer' && <label>Next due date<input type="date" name="nextDate" required/></label>}
        {reminder.metric !== 'Date' && <>
          <label className="maintenance-check"><input type="checkbox" checked={relative} name="relative"
            onChange={event => setRelative(event.target.checked)}/>Add distance to service odometer</label>
          <label>{relative ? `Distance after this service (${unit})` : `Next odometer target (${unit})`}
            <input name="nextReading" inputMode="numeric" required/></label>
        </>}
      </>}
    </>,
    async submit(form) {
      const get = (name: string) => String(form.get(name) ?? '').trim()
      const service: Service = { date: get('date'), odometer: get('odometer'), cost: get('cost'),
        description: get('description'), notes: get('notes') }
      if (!service.description || whole(service.odometer) === null || !/^\d+(\.\d{1,2})?$/.test(service.cost)) {
        throw new Error('Enter a description, a whole-number odometer reading, and a valid cost.')
      }
      let target: ReminderValues | null | undefined
      if (action === 'remove') target = null
      if (action === 'schedule') {
        const next = whole(get('nextReading'))
        const dueOdometer = next !== null && relative ? whole(String(Number(service.odometer) + next)) : next
        const dueDate = get('nextDate') || null
        if ((reminder.metric !== 'Odometer' && (!dueDate || dueDate < '0002-01-01')) ||
            (reminder.metric !== 'Date' && (dueOdometer === null || (relative && next === 0)))) {
          throw new Error('Enter valid targets for the next reminder.')
        }
        target = { ...reminder, dueDate, dueOdometer }
      }
      await data.enqueue(reminder, target, service)
    }
  }}/>
}
