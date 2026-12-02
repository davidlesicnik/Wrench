import { useCallback, useEffect, useState } from 'react'
import { vehicleRequest, ownerHeaders, type Owner } from './offlineAccess'

export const types = ['Fuel', 'Service', 'Repair', 'Upgrade', 'Tax']
type Expense = {
  id: number | string
  type: string
  date: string
  cost: number | string
  description?: string
  notes?: string
  odometer?: number | string | null
  fuelConsumed?: number | string | null
  isFillToFull?: boolean | string | null
  missedFuelUp?: boolean | string | null
}
export type LoadedExpense = Expense & { calendarDate: string, cents: number, pendingConfirmation?: boolean }
type History = { rows: LoadedExpense[], missing: string[] }

export function numberValue(value: unknown) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function calendarDate(value: string) {
  const iso = /^(\d{4}-\d{2}-\d{2})(?:$|[T ])/.exec(value)
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value)
  const date = iso?.[1] ?? (local && `${local[3]}-${local[1].padStart(2, '0')}-${local[2].padStart(2, '0')}`)
  if (!date) return ''
  const utc = new Date(date)
  return Number.isFinite(utc.getTime()) && utc.toISOString().slice(0, 10) === date ? date : ''
}

export function todayDate(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

const decimal = new Intl.NumberFormat('en-US', {
  useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2
})

const currency = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR' })
export function formatExpenseAmount(cents: number) {
  return currency.format(cents / 100)
}

export function expenseUrl(vehicleId: number) {
  return `/api/vehicles/${vehicleId}/expenses`
}

export function useExpenseHistory(vehicleId: number, { account, scope }: Owner) {
  const [history, setHistory] = useState<History | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const refresh = useCallback(() => {
    setLoading(true)
    setError(false)
    setAttempt(value => value + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await vehicleRequest(expenseUrl(vehicleId), { signal: controller.signal, headers: ownerHeaders({ account, scope }) })
        if (!response.ok) throw new Error()
        const { rows, missing }: { rows: Expense[], missing: string[] } = await response.json()
        const expenses = rows.map(row => ({
          ...row, calendarDate: calendarDate(row.date), cents: Number(decimal.format(Number(row.cost)).replace('.', ''))
        })).sort((a, b) => b.calendarDate.localeCompare(a.calendarDate))
        if (!controller.signal.aborted) { setHistory({ rows: expenses, missing }); setError(false) }
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    const reconnect = () => setAttempt(value => value + 1)
    window.addEventListener('online', reconnect)
    return () => {
      controller.abort()
      window.removeEventListener('online', reconnect)
    }
  }, [vehicleId, account, scope, attempt])

  return { history, error, refresh, loading }
}
