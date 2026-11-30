import { expect, test } from '@playwright/test'
import { calculateStatistics, periodBounds } from '../src/statisticsCalculator'
import { fuelConsumption } from '../src/homeOverview'
import type { LoadedExpense } from '../src/expenseHistory'

function record(date: string, values: Partial<LoadedExpense> = {}): LoadedExpense {
  return { id: date, date, calendarDate: date, cost: 1, cents: 100, type: 'Service', ...values }
}

test('rolling periods clamp leap days and compare equal, non-overlapping day ranges', () => {
  expect(periodBounds('12mo', '2024-02-29')).toEqual({
    start: '2023-03-01', previousStart: '2022-02-28', previousEnd: '2023-02-28'
  })
  expect(periodBounds('12mo', '2025-02-28')).toEqual({
    start: '2024-02-29', previousStart: '2023-02-28', previousEnd: '2024-02-28'
  })
  expect(periodBounds('90d', '2026-11-30')?.start).toBe('2026-09-02')
  const rows = ['2026-10-01', '2026-10-02', '2026-10-31', '2026-11-01', '2026-11-30', '2026-12-01'].map(date => record(date))
  expect(calculateStatistics(rows, '30d', '2026-11-30', 100)).toMatchObject({
    total: 200, comparison: { previous: 200, previousStart: '2026-10-02', previousEnd: '2026-10-31' }, count: 2
  })
})

test('All includes lifetime spending and caps the trend at the latest 24 calendar months', () => {
  const all = calculateStatistics([record('2020-01-31'), record('2026-11-30')], 'All', '2026-11-30', 100)
  expect(all.total).toBe(200)
  expect(all.comparison).toBeNull()
  expect(all.months).toHaveLength(24)
  expect(all.months[0].date).toBe('2024-12-01')
  expect(all.months.at(-1)).toEqual({ date: '2026-11-01', fuel: 0, other: 100 })
  expect(all.monthlyAverage).toBeCloseTo(200 / 82)
})

test('shares dated consumption, including a full fill before the cutoff and partial and missed fill-ups', () => {
  const fill = (date: string, odometer: number, fuelConsumed: number, flags: Partial<LoadedExpense> = {}) =>
    record(date, { type: 'Fuel', odometer, fuelConsumed, ...flags })
  const rows = [
    fill('2026-10-28', 100, 10),
    fill('2026-11-02', 150, 2, { isFillToFull: false }),
    fill('2026-11-07', 200, 5),
    fill('2026-11-10', 250, 3, { missedFuelUp: 'True', isFillToFull: 'False' }),
    fill('2026-11-13', 300, 10),
    fill('2026-11-17', 400, 6),
    fill('2026-12-01', 500, 20)
  ]
  const points = [{ date: '2026-11-07', value: 7 }, { date: '2026-11-17', value: 6 }]
  expect(calculateStatistics(rows, '30d', '2026-11-30', 100).consumption).toEqual(points)
  expect(fuelConsumption(rows.slice(0, -1), 100)).toMatchObject({ points, latest: 6, average: 6.5 })
})

test('missing readings leave measurements unavailable and same-day readings count toward the range', () => {
  const rows = [
    record('2026-11-05', { odometer: null }),
    record('2026-11-20', { odometer: '0' }),
    record('2026-11-20', { odometer: 100 }),
    record('2026-11-30', { odometer: '' })
  ]
  const calc = (entries: LoadedExpense[]) => calculateStatistics(entries, '30d', '2026-11-30', 100)
  expect(calc(rows)).toMatchObject({ distance: 100, costPerUnit: 4, odometer: [{ date: '2026-11-20', value: 0 }], count: 4 })
  expect(calc(rows.slice(0, 2))).toMatchObject({ distance: null, costPerUnit: null, total: 200 })
  expect(calc([])).toMatchObject({ total: 0, monthlyAverage: 0, distance: null, costPerUnit: null, consumption: [], months: [] })
})
