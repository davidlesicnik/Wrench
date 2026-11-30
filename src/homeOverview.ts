import { numberValue, type LoadedExpense } from './expenseHistory'

export function homeOverview(rows: LoadedExpense[], today: string) {
  const [year, month, day] = today.split('-').map(Number)
  const monthStart = today.slice(0, 7) + '-01'
  const previousEnd = new Date(Date.UTC(year, month - 1, 0))
  previousEnd.setUTCDate(Math.min(previousEnd.getUTCDate(), day))
  const through = previousEnd.toISOString().slice(0, 10)
  const previousStart = through.slice(0, 7) + '-01'
  const recorded = rows.filter(row => row.calendarDate && row.calendarDate <= today)
  let fuelCents = 0
  let otherCents = 0
  let previousCents = 0
  let mileage: { value: number, date: string } | null = null
  for (const row of recorded) {
    if (row.calendarDate >= monthStart) {
      if (row.type === 'Fuel') fuelCents += row.cents
      else otherCents += row.cents
    } else if (row.calendarDate >= previousStart && row.calendarDate <= through) {
      previousCents += row.cents
    }
    const value = numberValue(row.odometer)
    if (value !== null && value >= 0 && (!mileage || value > mileage.value)) mileage = { value, date: row.calendarDate }
  }
  const recent = [...recorded].sort((a, b) => b.calendarDate.localeCompare(a.calendarDate)
    || (numberValue(b.id) ?? 0) - (numberValue(a.id) ?? 0)).slice(0, 3)
  return { recorded, mileage, fuelCents, otherCents, previousCents, through, recent }
}

export function fuelConsumption(rows: LoadedExpense[], factor: number) {
  const readings = rows.filter(row => row.type === 'Fuel').flatMap(row => {
    const odometer = numberValue(row.odometer)
    return odometer !== null && odometer >= 0 ? [{ ...row, odometer }] : []
  }).sort((a, b) => a.odometer - b.odometer || a.calendarDate.localeCompare(b.calendarDate))
  let start: number | null = null
  let pending = 0
  let total = 0
  const points: { date: string, value: number }[] = []
  for (const row of readings) {
    const full = String(row.isFillToFull).toLowerCase() !== 'false'
    const missed = String(row.missedFuelUp).toLowerCase() === 'true'
    const fuel = numberValue(row.fuelConsumed)
    if (missed || fuel === null || fuel <= 0) {
      start = full ? row.odometer : null
      pending = 0
      continue
    }
    pending += fuel
    if (!full) continue
    if (start !== null && row.odometer > start) {
      const value = pending * factor / (row.odometer - start)
      points.push({ date: row.calendarDate, value })
      total += value
    }
    start = row.odometer
    pending = 0
  }
  return { points, latest: points.at(-1)?.value ?? null, average: points.length ? total / points.length : null }
}
