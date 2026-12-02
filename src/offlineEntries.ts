import { useCallback, useEffect, useRef, useState } from 'react'
import { save, stored } from './maintenanceStorage'
import { vehicleRequest, ownerHeaders, type Owner } from './offlineAccess'
import type { ReminderValues } from './reminders'

export type ExpenseInput = Record<string, FormDataEntryValue | boolean>

export type Draft = { kind: 'expenses', body: ExpenseInput } |
  { kind: 'reminders', body: { target: ReminderValues } }

export type Entry = Draft & {
  id: string
  phase: 'queued' | 'sending' | 'review' | 'rejected' | 'saved'
}

export function entryName(entry: Entry) {
  if (entry.kind === 'reminders') return entry.body.target.description
  const { description, notes, type } = entry.body
  return String(description || notes || type)
}

export function useOfflineEntries({ account, scope }: Owner, vehicle: number, authenticated: boolean,
  refresh: (kind: Draft['kind']) => void) {
  const key = `entries:${account}:${scope}:${vehicle}`
  const base = `/api/vehicles/${vehicle}/`
  const [entries, setEntries] = useState<Entry[]>([])
  const channel = useRef<BroadcastChannel>(null)
  const onRefresh = useRef(refresh)
  onRefresh.current = refresh

  const update = useCallback(async (edit: (entries: Entry[]) => Entry[]) => {
    await navigator.locks.request(key, async () => {
      const current = await stored<Entry[]>(key) ?? []
      const next = edit(current)
      await save(key, next)
      setEntries(next)
      channel.current?.postMessage('entries')
    })
  }, [key])

  const sync = useCallback(async () => {
    if (!authenticated || !account || !navigator.onLine || !navigator.locks) return
    try {
      await navigator.locks.request(key + ':sync', async () => {
        const entries = await stored<Entry[]>(key)
        if (!entries?.length) return
        const headers = ownerHeaders({ account, scope })
        const session = await fetch('/api/session', { headers })
        if (!session.ok) return
        const transition = (id: string, from: Entry['phase'], to: Entry['phase']) => {
          let changed = false
          return update(rows => rows.map(row => {
            if (row.id !== id || row.phase !== from) return row
            changed = true
            return { ...row, phase: to }
          })).then(() => changed)
        }

        for (const entry of entries) {
          if (entry.phase === 'sending') {
            await transition(entry.id, 'sending', 'review')
            continue
          }
          if (entry.phase === 'queued') {
            if (!navigator.onLine || !await transition(entry.id, 'queued', 'sending')) continue
            const response = await fetch(base + entry.kind, {
              method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(entry.body)
            }).catch(() => null)
            const refusedAccess = response?.headers.has('X-Wrench-Auth') || response?.status === 412
            const phase = refusedAccess ? 'queued' : response?.ok ? 'saved'
              : response && [400, 401, 403, 404, 405, 413, 415, 422].includes(response.status) ? 'rejected' : 'review'
            await transition(entry.id, 'sending', phase)
            if (refusedAccess || !response) break
            if (phase !== 'saved') continue
          } else if (entry.phase !== 'saved') continue

          // Keep the local copy until a live read can refresh the offline cache.
          const records = await vehicleRequest(base + entry.kind, { headers }).catch(() => null)
          if (records?.ok && !records.headers.has('X-Wrench-Offline') &&
              (entry.kind === 'reminders' || !(await records.json()).missing.includes(entry.body.type))) {
            await update(rows => rows.filter(row => row.id !== entry.id))
            onRefresh.current(entry.kind)
            channel.current?.postMessage(entry.kind)
          }
        }
      })
    } catch {
      // The persisted entries will be read again on the next reconnect or manual sync.
    }
  }, [account, authenticated, base, key, scope, update])

  useEffect(() => {
    if (!account || !navigator.locks) return
    let mounted = true
    const load = () => { void stored<Entry[]>(key).then(rows => {
      if (mounted) setEntries(rows ?? [])
    }).catch(() => {}) }
    const updates = new BroadcastChannel(key)
    channel.current = updates
    updates.onmessage = event => {
      load()
      if (event.data === 'expenses' || event.data === 'reminders') onRefresh.current(event.data)
    }
    load()
    void sync()
    const resume = () => { if (!document.hidden) void sync() }
    window.addEventListener('online', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      mounted = false
      updates.close()
      channel.current = null
      window.removeEventListener('online', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [account, key, sync])

  const pending = entries.some(entry => ['queued', 'sending', 'saved'].includes(entry.phase))
  useEffect(() => {
    if (!pending || !authenticated) return
    const retry = window.setInterval(() => { if (!document.hidden) void sync() }, 5000)
    return () => clearInterval(retry)
  }, [authenticated, pending, sync])

  async function enqueue(draft: Draft) {
    await update(rows => [...rows, { ...draft, id: crypto.randomUUID(), phase: 'queued' }])
    void sync()
  }

  async function resolve(entry: Entry, retry: boolean) {
    await update(rows => rows.flatMap(row => {
      if (row.id !== entry.id || row.phase !== entry.phase || ['sending', 'saved'].includes(row.phase)) return [row]
      return retry ? [{ ...row, phase: 'queued' }] : []
    }))
    if (retry) void sync()
  }

  return { entries, enqueue, sync, resolve }
}

export type OfflineEntries = ReturnType<typeof useOfflineEntries>
