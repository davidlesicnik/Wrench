import { useCallback, useEffect, useRef, useState } from 'react'
import { calendarDate } from './expenseHistory'
import { moveRecords, save, stored } from './maintenanceStorage'
import { vehicleRequest, ownerHeaders, savedAt, type Owner } from './offlineAccess'
import { parseReminders, type Reminder, type ReminderValues } from './reminders'

export type Service = { date: string, odometer: string, description: string, cost: string, notes: string }
type Change = { original: ReminderValues, target: ReminderValues | null, approved?: ReminderValues }
export type Work = {
  id: string, reminder: Reminder, service?: Service, serviceId?: number, change?: Change,
  phase: 'queued' | 'applying' | 'uploading' | 'review' | 'service-paused' | 'conflict' | 'paused' | 'done', removed?: boolean, error?: string, conflict?: ReminderValues
}
type Snapshot = { rows: Reminder[], fetchedAt: number }
export type ServiceMatch = { id: number, date: string, odometer: string, cost: string }

export function canDeleteLocalService(work: Work) {
  return Boolean(work.service && !work.serviceId && ['queued', 'service-paused'].includes(work.phase))
}

class RequestError extends Error {
  constructor(public status: number, public data: { removed?: boolean, current?: ReminderValues }) {
    super(status === 401 || status === 403 ? 'The configured key needs permission for this action.'
      : status === 404 || status === 405 ? 'This LubeLogger version does not support this action.'
      : status === 412 ? 'This work belongs to a different garage.'
      : status === 400 || status === 422 ? 'LubeLogger rejected the details.'
      : 'Could not reach LubeLogger. Try again.')
  }
}

export function workStatus(work: Work) {
  switch (work.phase) {
    case 'done':
      return { kind: 'synced', label: 'Synced with LubeLogger' }
    case 'conflict':
    case 'paused':
    case 'review':
    case 'service-paused':
      return { kind: 'review', label: 'Needs review' }
    case 'applying':
    case 'uploading':
      return { kind: 'syncing', label: 'Syncing' }
    case 'queued':
      return { kind: 'saved', label: 'Saved on this device',
        detail: work.service && !work.serviceId ? 'Waiting for service upload' : 'Reminder change pending' }
  }
}

export function useMaintenance({ account, scope }: Owner, vehicle: number, refreshExpenses: () => void) {
  const legacyKey = `maintenance:${scope}:${vehicle}`
  const key = account ? `${account}:${scope}:${vehicle}` : `${scope}:${vehicle}`
  const queueKey = 'maintenance:' + key
  const snapshotKey = 'reminders:' + key
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [work, setWork] = useState<Work[]>([])
  const [legacyCount, setLegacyCount] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const channel = useRef<BroadcastChannel>(null)
  const refreshExpenseRef = useRef(refreshExpenses)
  refreshExpenseRef.current = refreshExpenses

  const fetchRecords = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    const response = await vehicleRequest(`/api/vehicles/${vehicle}/${path}`, {
      method, headers: { ...ownerHeaders({ account, scope }), 'X-Wrench-Garage': scope, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    const data = await response.json().catch(() => undefined)
    if (!response.ok) throw new RequestError(response.status, data ?? {})
    if (data === undefined) throw new Error('Could not read the LubeLogger response.')
    return { data, savedAt: savedAt(response) }
  }, [account, scope, vehicle])
  const request = useCallback(async (path: string, method?: string, body?: unknown) =>
    (await fetchRecords(path, method, body)).data, [fetchRecords])

  const persist = useCallback(async (next: Work[]) => {
    await save(queueKey, next)
    setWork(next)
    channel.current?.postMessage('queue')
  }, [queueKey])

  const refresh = useCallback(async () => {
    if (!scope) return
    setLoading(true)
    try {
      if (!navigator.locks) {
        setSnapshot({ rows: parseReminders(await request('reminders'), vehicle), fetchedAt: Date.now() })
        setError('')
        return
      }
      await navigator.locks.request(queueKey + ':sync', async () => {
        const update = (id: string, change: (item: Work) => Work) => navigator.locks.request(queueKey, async () => {
          const latest = await stored<Work[]>(queueKey) ?? []
          const index = latest.findIndex(item => item.id === id)
          if (index < 0) return
          const item = change(latest[index])
          if (item !== latest[index]) {
            latest[index] = item
            await persist(latest)
          }
          return item
        })
        // Verify the live garage before dispatching anything from the local queue.
        const result = await fetchRecords('reminders')
        const rows = parseReminders(result.data, vehicle)
        if (result.savedAt) {
          setSnapshot({ rows, fetchedAt: result.savedAt })
          setError('')
          return
        }
        const pending = await stored<Work[]>(queueKey).catch(() => undefined) ?? []
        let changed = false
        for (const candidate of pending) {
          if (candidate.phase === 'uploading') {
            await update(candidate.id, item => ({ ...item, phase: 'review' }))
            continue
          }
          if (candidate.phase === 'applying') {
            await update(candidate.id, item => ({ ...item, phase: 'queued' }))
          }
          const claimed = await update(candidate.id, item => item.phase !== 'queued' ? item :
            { ...item, phase: item.service && !item.serviceId ? 'uploading' : 'applying' })
          if (!claimed || !['uploading', 'applying'].includes(claimed.phase)) continue
          let item = claimed
          if (item.service && item.phase === 'uploading') {
            try {
              const receipt = await request('maintenance-service', 'POST', item.service)
              if (!Number.isInteger(receipt.id) || receipt.id < 1) throw new Error('Missing receipt')
              item = (await update(item.id, current => ({ ...current, phase: 'applying', serviceId: receipt.id })))!
              refreshExpenseRef.current()
              channel.current?.postMessage('service')
            } catch (cause) {
              await update(item.id, current => ({ ...current,
                phase: cause instanceof RequestError && cause.status < 500 ? 'service-paused' : 'review',
                error: cause instanceof Error ? cause.message : undefined }))
              continue
            }
          }
          if (item.change) {
            try {
              await request(`reminders/${item.reminder.id}`, 'PUT', item.change)
              changed = true
            } catch (cause) {
              const known = cause instanceof RequestError && cause.status < 500
              await update(item.id, current => ({ ...current,
                phase: known ? (cause.status === 409 ? 'conflict' : 'paused') : 'queued',
                removed: known && cause.data.removed, conflict: known ? cause.data.current : undefined, error: cause instanceof Error ? cause.message : undefined }))
              continue
            }
          }
          await update(item.id, current => ({ ...current, phase: 'done', error: undefined }))
        }
        const data = { rows: changed ? parseReminders(await request('reminders'), vehicle) : rows, fetchedAt: Date.now() }
        setSnapshot(data)
        await save(snapshotKey, data).catch(() => undefined)
        channel.current?.postMessage('snapshot')
        setError('')
      })
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : 'Could not load reminders.')
    } finally { setLoading(false) }
  }, [fetchRecords, persist, queueKey, request, scope, snapshotKey, vehicle])

  useEffect(() => {
    let active = true
    const loadCache = () => {
      void stored<Snapshot>(snapshotKey).then(data => { if (active && data) setSnapshot(data) }).catch(() => {})
      void stored<Work[]>(queueKey).then(data => { if (active && data) setWork(data) }).catch(() => {})
    }
    const updates = new BroadcastChannel(queueKey)
    channel.current = updates
    updates.onmessage = event => {
      loadCache()
      if (event.data === 'service') refreshExpenseRef.current()
    }
    loadCache()
    if (account) void stored<Work[]>(legacyKey).then(rows => {
      if (active) setLegacyCount(rows?.filter(row => row.phase !== 'done').length ?? 0)
    }).catch(() => {})
    void refresh()
    const resume = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    return () => {
      active = false
      updates.close()
      channel.current = null
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
    }
  }, [account, legacyKey, queueKey, snapshotKey, refresh])

  const pending = work.some(entry => ['queued', 'applying', 'uploading'].includes(entry.phase))
  useEffect(() => {
    if (!pending) return
    const retry = window.setInterval(() => { if (!document.hidden && navigator.onLine) void refresh() }, 5000)
    return () => clearInterval(retry)
  }, [pending, refresh])

  async function mutate(edit: (items: Work[]) => Work[]) {
    if (!navigator.locks) throw new Error('Open Wrench over HTTPS to save maintenance on this device.')
    await navigator.locks.request(queueKey, async () => {
      await persist(edit(await stored<Work[]>(queueKey) ?? []))
    })
    void refresh()
  }

  async function enqueue(reminder: Reminder, target?: ReminderValues | null, service?: Service) {
    await mutate(items => {
      const existing = items.find(row => row.reminder.id === reminder.id && row.phase !== 'done')
      const change = target !== undefined ? { original: existing?.change?.original ?? reminder, target } : undefined
      if (existing) {
        if (service || existing.phase !== 'queued' || !change) throw new Error('Resolve the pending work for this reminder first.')
        return items.map(row => row.id === existing.id ? { ...row, change } : row)
      }
      return [...items, { id: crypto.randomUUID(), reminder, change, service, phase: 'queued' }]
    })
  }

  function cancel(item: Work, service = false) {
    return mutate(items => items.flatMap(row => {
      if (row.id !== item.id || ['done', 'applying'].includes(row.phase)) return [row]
      if (service) return canDeleteLocalService(row) ? [] : [row]
      if (!row.change) return [row]
      if (!row.service) return []
      return [{ ...row, change: undefined, phase: row.serviceId ? 'done' : row.phase }]
    }))
  }

  async function resolve(item: Work, serviceId?: number) {
    if (serviceId !== undefined && !(await matches(item)).some(match => Number(match.id) === serviceId)) {
      throw new Error('That service no longer matches. Close and reopen the review to check for updated records.')
    }
    await mutate(items => items.map(row => row.id === item.id && ['conflict', 'paused', 'review', 'service-paused'].includes(row.phase)
      ? { ...row, phase: 'queued', serviceId: row.serviceId ?? serviceId,
        change: row.change && { ...row.change, approved: row.conflict ?? row.change.approved } } : row))
    if (serviceId) {
      refreshExpenseRef.current()
      channel.current?.postMessage('service')
    }
  }

  async function matches(item: Work): Promise<ServiceMatch[]> {
    const rows = await request('maintenance-service') as ServiceMatch[]
    const service = item.service!
    const cents = (cost: string) => Math.round(Number(String(cost).replace(',', '.')) * 100)
    return rows.filter(row => Number.isInteger(Number(row.id)) && Number(row.id) > 0 &&
      calendarDate(row.date) === service.date && Number(row.odometer) === Number(service.odometer) &&
      String((row as ServiceMatch & { description?: string }).description ?? '').trim() === service.description.trim() &&
      cents(row.cost) === cents(service.cost))
  }

  async function importLegacy() {
    const session = await fetch('/api/session', { headers: ownerHeaders({ account, scope }) }).catch(() => null)
    if (!session?.ok) throw new Error('Sign in online before importing older changes.')
    function prepare(item: Work): Work | undefined {
      if (item.phase === 'done') return
      if (item.phase === 'uploading') return { ...item, phase: 'review' }
      if (item.phase === 'queued' || item.phase === 'applying') {
        return { ...item, phase: item.service && !item.serviceId ? 'service-paused' : 'paused' }
      }
      return item
    }
    await navigator.locks.request(legacyKey + ':sync', () =>
      navigator.locks.request(legacyKey, () => navigator.locks.request(queueKey,
        () => moveRecords<Work>(legacyKey, queueKey, prepare))))
    setLegacyCount(0)
    setWork(await stored<Work[]>(queueKey) ?? [])
    channel.current?.postMessage('queue')
  }

  return { snapshot, work, legacyCount, importLegacy, error, loading, refresh, request, enqueue, cancel, resolve, matches }
}
export type MaintenanceData = ReturnType<typeof useMaintenance>
