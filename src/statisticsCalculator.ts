import { numberValue, type LoadedExpense } from './expenseHistory'
import { fuelConsumption } from './homeOverview'

export const periods = ['30d', '90d', '12mo', 'All'] as const
export type Period = typeof periods[number]

const dayMs = 86_400_000
const isoDate = (date: Date) => date.toISOString().slice(0, 10)
const shiftDays = (date: string, days: number) => isoDate(new Date(Date.parse(date) + days * dayMs))
const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1
const monthDate = (month: number) => isoDate(new Date(Date.UTC(Math.floor(month / 12), month % 12, 1)))

export function periodBounds(period: Period, today: string) {
  if (period === 'All') return null
  let start: string
  if (period === '12mo') {
    const [year, month, day] = today.split('-').map(Number)
    const lastDay = new Date(Date.UTC(year - 1, month, 0)).getUTCDate()
    start = shiftDays(isoDate(new Date(Date.UTC(year - 1, month - 1, Math.min(day, lastDay)))), 1)
  } else {
    start = shiftDays(today, period === '30d' ? -29 : -89)
  }
  const days = (Date.parse(today) - Date.parse(start)) / dayMs + 1
  return { start, previousStart: shiftDays(start, -days), previousEnd: shiftDays(start, -1) }
}

export function calculateStatistics(rows: LoadedExpense[], period: Period, today: string, consumptionFactor: number) {
  const bounds = periodBounds(period, today)
  const recorded = rows.filter(row => row.calendarDate && row.calendarDate <= today)
  const current = recorded.filter(row => !bounds || row.calendarDate >= bounds.start)
    .sort((a, b) => a.calendarDate.localeCompare(b.calendarDate))
  const oldest = current[0]?.calendarDate
  const lastMonth = monthIndex(today)
  const firstMonth = bounds ? monthIndex(bounds.start) : Math.max(monthIndex(oldest ?? today), lastMonth - 23)
  const months = oldest ? Array.from({ length: lastMonth - firstMonth + 1 }, (_, index) => ({
    date: monthDate(firstMonth + index), fuel: 0, other: 0
  })) : []

  let total = 0
  let fuel = 0
  let low = Infinity
  let high = -Infinity
  let readings = 0
  const odometer: { date: string, value: number }[] = []
  const categories = new Map<string, number>()
  for (const row of current) {
    const isFuel = row.type === 'Fuel'
    total += row.cents
    if (isFuel) fuel += row.cents
    categories.set(row.type, (categories.get(row.type) ?? 0) + row.cents)
    const month = months[monthIndex(row.calendarDate) - firstMonth]
    if (month) month[isFuel ? 'fuel' : 'other'] += row.cents

    const value = numberValue(row.odometer)
    if (value === null || value < 0) continue
    low = Math.min(low, value)
    high = Math.max(high, value)
    readings++
    if (odometer.at(-1)?.date !== row.calendarDate) odometer.push({ date: row.calendarDate, value })
  }

  const distance = readings >= 2 ? high - low : null
  const lifetimeMonths = oldest
    ? lastMonth - monthIndex(oldest) + Number(today.slice(8) >= oldest.slice(8))
    : 1
  const averageMonths = period === 'All' ? Math.max(1, lifetimeMonths) : { '30d': 1, '90d': 3, '12mo': 12 }[period]
  const comparison = bounds && {
    ...bounds,
    previous: recorded.filter(row => row.calendarDate >= bounds.previousStart && row.calendarDate <= bounds.previousEnd)
      .reduce((sum, row) => sum + row.cents, 0)
  }
  const consumption = fuelConsumption(recorded, consumptionFactor).points
    .filter(point => !bounds || point.date >= bounds.start)
    .sort((a, b) => a.date.localeCompare(b.date))

  return {
    total, fuel, distance, comparison, months, odometer, consumption, count: current.length,
    costPerUnit: distance !== null && distance > 0 ? total / distance : null,
    monthlyAverage: total / averageMonths,
    breakdown: total === 0 ? [] : [...categories].sort(([, a], [, b]) => b - a)
      .map(([name, cents]) => ({ name, cents, share: cents / total }))
  }
}
