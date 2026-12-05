import { useState } from 'react'
import { formatExpenseAmount } from './expenseHistory'
import { entryName, entryStatus, type Draft, type Entry, type OfflineEntries } from './offlineEntries'

export function OfflineActivity({ data, kind }: { data: OfflineEntries, kind: Draft['kind'] }) {
  const [error, setError] = useState('')
  const entries = data.entries.filter(entry => entry.kind === kind)
  if (!entries.length) return null

  function resolve(entry: Entry, retry: boolean) {
    if (retry && entry.phase === 'review' && !window.confirm('Only retry if you checked LubeLogger and the entry is missing. Retry this upload?')) return
    if (!retry && entry.phase === 'review' && !window.confirm('Remove this entry from the device queue? Check its status in LubeLogger first.')) return
    setError('')
    void data.resolve(entry, retry).catch(() => setError('Could not update the device queue. Try again.'))
  }

  return <section className="panel-card maintenance-work" aria-label="Offline activity">
    {error && <p role="alert">{error}</p>}
    {entries.map(entry => <article key={entry.id}>
      <div className="maintenance-work-heading">
        <strong>{entryName(entry)}</strong>
        <span className="maintenance-work-status" role="status"
          data-status={entry.phase === 'review' || entry.phase === 'rejected' ? 'review'
            : entry.phase === 'saved' ? 'synced' : entry.phase === 'sending' ? 'syncing' : 'saved'}>{entryStatus[entry.phase]}</span>
      </div>
      <p className="home-note">{entry.kind === 'expenses' ?
        `${entry.body.type} · ${formatExpenseAmount(Math.round(Number(entry.body.cost) * 100))} · ${entry.body.date}` :
        [entry.body.target.dueDate, entry.body.target.dueOdometer === null ? null :
          `Odometer target ${entry.body.target.dueOdometer.toLocaleString()}`].filter(Boolean).join(' · ')}</p>
      {entry.phase === 'review' && <p>Check for this entry in LubeLogger before retrying.</p>}
      <div className="maintenance-actions">
        {entry.phase === 'queued' && <button className="secondary" onClick={() => void data.sync()}>Sync now</button>}
        {['review', 'rejected'].includes(entry.phase) &&
          <button className="secondary" onClick={() => resolve(entry, true)}>Retry upload</button>}
        {['queued', 'review', 'rejected'].includes(entry.phase) &&
          <button className="secondary" onClick={() => resolve(entry, false)}>Remove from queue</button>}
        {entry.kind === 'expenses' && entry.phase === 'saved' &&
          <button className="secondary" onClick={() => resolve(entry, false)}>Dismiss synced entry</button>}
      </div>
    </article>)}
  </section>
}
