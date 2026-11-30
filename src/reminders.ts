import { calendarDate, numberValue } from './expenseHistory'

export type Metric = 'Date' | 'Odometer' | 'Both'
export type ReminderValues = {
  description: string, metric: Metric, dueDate: string | null, dueOdometer: number | null, notes: string, tags: string
}
export type Reminder = ReminderValues & { id: number, urgency: number, remaining: number | null }
export const urgencyLabels = ['Scheduled', 'Due soon', 'Due very soon', 'Overdue']

export function parseReminders(data: unknown, vehicle: number): Reminder[] {
  if (!Array.isArray(data)) throw new Error('Invalid reminder response')
  const ids = new Set<number>()
  return data.map((row): Reminder => {
    const field = (name: string) => row?.[name] ?? row?.[name[0].toUpperCase() + name.slice(1)]
    const id = numberValue(field('id'))
    const metric = (['Date', 'Odometer', 'Both'] as const).find(item =>
      item.toLowerCase() === String(field('userMetric') ?? field('metric')).toLowerCase())
    const date = calendarDate(String(field('dueDate')))
    const dueOdometer = metric === 'Date' ? null : numberValue(field('dueOdometer'))
    if (id === null || !Number.isInteger(id) || id < 1 || ids.has(id) || numberValue(field('vehicleId')) !== vehicle || !metric ||
        (metric !== 'Odometer' && (!date || date < '0002-01-01')) ||
        (metric !== 'Date' && (dueOdometer === null || !Number.isInteger(dueOdometer) || dueOdometer < 0))) {
      throw new Error('Invalid reminder response')
    }
    ids.add(id)
    return {
      id, metric, dueDate: metric === 'Odometer' ? null : date, dueOdometer,
      description: String(field('description') ?? '').trim() || 'Maintenance reminder',
      notes: String(field('notes') ?? ''), tags: String(field('tags') ?? ''),
      remaining: metric === 'Date' ? null : numberValue(field('dueDistance')),
      urgency: ['noturgent', 'urgent', 'veryurgent', 'pastdue'].indexOf(String(field('urgency')).toLowerCase())
    }
  }).sort((a, b) => b.urgency - a.urgency || (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31') ||
    (a.remaining ?? Infinity) - (b.remaining ?? Infinity) || a.id - b.id)
}

export function whole(value: string) {
  return /^\d+$/.test(value) && Number(value) <= 2147483647 ? Number(value) : null
}

export function monthAt(date: string, amount: number) {
  const result = new Date(date.slice(0, 7) + '-01T00:00:00Z')
  result.setUTCMonth(result.getUTCMonth() + amount)
  return result.toISOString().slice(0, 10)
}

export function datePreset(date: string, months: number) {
  const start = monthAt(date, months)
  const last = new Date(Date.parse(monthAt(start, 1)) - 86400000).getUTCDate()
  return start.slice(0, 8) + String(Math.min(last, Number(date.slice(8)))).padStart(2, '0')
}
