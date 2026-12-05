import { requestUpstream } from './upstream.mjs'
const families = { Fuel: 'gas', Service: 'service', Repair: 'repair', Upgrade: 'upgrade', Tax: 'tax' }

export function formFor(input, vehicleId) {
  if (!input || !Object.hasOwn(families, input.type)) return
  const { type, date, cost, odometer, description, fuelConsumed, notes } = input
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date))
      || new Date(date).toISOString().slice(0, 10) !== date || !/^\d+(\.\d{1,2})?$/.test(cost)) return
  const [year, month, day] = date.split('-')
  const form = new URLSearchParams({ vehicleId, date: month + '/' + day + '/' + year, cost, notes: String(notes ?? '') })
  if (type !== 'Tax') {
    if (!/^\d+$/.test(odometer)) return
    form.set('odometer', odometer)
  }
  if (type === 'Fuel') {
    if (!/^\d+(\.\d{1,3})?$/.test(fuelConsumed) || Number(fuelConsumed) <= 0) return
    form.set('fuelConsumed', fuelConsumed)
    for (const flag of ['isFillToFull', 'missedFuelUp']) form.set(flag, String(input[flag] === true))
  } else {
    if (typeof description !== 'string' || !description.trim()) return
    form.set('description', description.trim())
    if (type === 'Tax') form.set('isRecurring', String(input.isRecurring === true))
  }
  return form
}

export async function vehicleRecords(resource, vehicleId, base, options) {
  const url = new URL('api/vehicle/' + resource, base)
  url.searchParams.set('vehicleId', vehicleId)
  const response = await requestUpstream(url, options)
  if (!response.ok) throw new Error('Could not load vehicle records')
  const rows = await response.json()
  if (!Array.isArray(rows)) throw new Error('Expected a list of vehicle records')
  return rows
}

export async function expenses(req, res, vehicleId, base, apiKey) {
  const options = { headers: { 'x-api-key': apiKey, 'culture-invariant': 'true' } }
  try {
    if (req.method === 'GET') {
      const lists = await Promise.allSettled(Object.entries(families).map(async ([type, family]) => {
        const rows = await vehicleRecords(family + 'records', vehicleId, base, options)
        return rows.map(row => ({
          id: row.id, type, date: row.date, cost: row.cost, description: row.description, notes: row.notes,
          odometer: row.odometer, fuelConsumed: row.fuelConsumed, isFillToFull: row.isFillToFull, missedFuelUp: row.missedFuelUp
        }))
      }))
      const rows = lists.flatMap(list => list.status === 'fulfilled' ? list.value : [])
      const missing = Object.keys(families).filter((_, index) => lists[index].status === 'rejected')
      if (missing.length === lists.length) return res.writeHead(502).end()
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ rows, missing }))
      return
    }
    if (req.method !== 'POST') return res.writeHead(405).end()
    if (req.headers['content-type'] !== 'application/json' || req.headers['sec-fetch-site'] === 'cross-site') return res.writeHead(415).end()
    let size = 0
    const chunks = []
    for await (const chunk of req) {
      size += chunk.length
      if (size > 32768) return res.writeHead(413).end()
      chunks.push(chunk)
    }
    let input
    try { input = JSON.parse(Buffer.concat(chunks).toString()) } catch { return res.writeHead(400).end() }
    const body = formFor(input, vehicleId)
    if (!body) return res.writeHead(400).end()
    const url = new URL('api/vehicle/' + families[input.type] + 'records/add', base)
    const response = await requestUpstream(url, { ...options, method: 'POST', body })
    if (!response.ok) return res.writeHead([400, 401, 403, 422].includes(response.status) ? response.status : 502).end()
    const receipt = await response.text()
    if (receipt.trim().startsWith('<') || /^false$/i.test(receipt.trim())) return res.writeHead(502).end()
    if (receipt.trim().startsWith('{')) {
      const result = JSON.parse(receipt)
      if (result.success === false || result.Success === false) return res.writeHead(422).end()
      const additional = result.additionalData ?? result.AdditionalData
      const recordId = additional?.recordId ?? additional?.RecordId
      const id = typeof recordId === 'number' || typeof recordId === 'string' ? Number(recordId) : 0
      if (Number.isSafeInteger(id) && id > 0) {
        return res.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify({ id }))
      }
    }
    res.writeHead(201).end()
  } catch {
    res.writeHead(502).end()
  }
}
