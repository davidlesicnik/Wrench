import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const fixtures = new URL('./fixtures/lubelogger/', import.meta.url)
const records = new Map()
for (const id of [4, 5, 6]) {
  records.set(id + 'gas', [
    { id: 1, date: '10/31/2026', cost: 5, notes: 'October fill' },
    { id: 2, date: '2026-11-01T00:00:00+14:00', cost: '12.34', notes: 'November fill' }
  ])
  records.set(id + 'service', [{ id: 1, date: '11/2/2026', cost: 7.66, description: 'November service' }])
}
records.set('7gas', [
  { id: 1, date: '10/27/2026', cost: 10, odometer: '1000', fuelConsumed: '30', isFillToFull: 'True' },
  { id: 2, date: '10/31/2026', cost: 20, odometer: '1100', fuelConsumed: '7', isFillToFull: 'True' },
  { id: 3, date: '11/2/2026', cost: 15, odometer: '1200', fuelConsumed: '8', isFillToFull: 'False', missedFuelUp: 'True' },
  { id: 4, date: '11/8/2026', cost: 20, odometer: '1450', fuelConsumed: '20', isFillToFull: true },
  { id: 5, date: '11/12/2026', cost: 15, odometer: '1550', fuelConsumed: '8', isFillToFull: false },
  { id: 6, date: '11/24/2026', cost: 35, odometer: '1800', fuelConsumed: '20', isFillToFull: true }
])
records.set('7service', [
  { id: 1, date: '11/29/2026', cost: 25, description: 'Tire rotation', notes: 'Front to rear', odometer: '1900' },
  { id: 2, date: '12/1/2026', cost: 100, description: 'Future service', odometer: '2200' }
])
createServer(async (req, res) => {
  if (req.url === '/') return res.end('ready')
  if (req.headers['x-api-key'] !== 'test-key') return res.writeHead(401).end()
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname === '/prefix/images/tourer.png') {
    const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2WsAAAAASUVORK5CYII='
    return res.writeHead(200, { 'Content-Type': 'image/png' }).end(Buffer.from(pixel, 'base64'))
  }
  if (url.pathname === '/prefix/api/vehicle/reminders' && req.method === 'GET') {
    if (req.headers['culture-invariant'] !== 'true') return res.writeHead(400).end()
    return res.end(JSON.stringify(url.searchParams.get('vehicleId') === '7' ? [
      { Id: '1', Description: 'Inspection', UserMetric: 'Date', Urgency: 'NotUrgent', DueDate: '2027-01-20' },
      { id: 2, description: 'Oil change', userMetric: 'Odometer', urgency: 'Urgent', dueOdometer: 2500, dueDistance: 600 }
    ] : []))
  }
  const match = /^\/prefix\/api\/vehicle\/(gas|service|repair|upgrade|tax)records(\/add)?$/.exec(url.pathname)
  if (match) {
    if (req.headers['culture-invariant'] !== 'true') return res.writeHead(400).end()
    if (req.method === 'GET' && !match[2]) {
      const id = url.searchParams.get('vehicleId')
      if (id === '6' && match[1] === 'repair') return res.writeHead(502).end()
      return res.end(JSON.stringify(records.get(id + match[1]) ?? []))
    }
    if (req.method !== 'POST' || !match[2]) return res.writeHead(405).end()
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const form = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()))
    if (!form.vehicleId || !/^\d{2}\/\d{2}\/\d{4}$/.test(form.date)) return res.writeHead(400).end()
    const key = form.vehicleId + match[1]
    const rows = records.get(key) ?? []
    rows.push({ ...form, id: rows.length + 1 })
    records.set(key, rows)
    return res.end('true')
  }
  if (req.url !== '/prefix/api/vehicles' || req.method !== 'GET') return res.writeHead(404).end()
  res.end(await readFile(new URL('garage.json', fixtures)))
}).listen(4192, '127.0.0.1')
