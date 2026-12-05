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
let reminderId = 2
const reminders = [
  { Id: '1', VehicleId: '7', Description: 'Inspection', UserMetric: 'Date', Urgency: 'NotUrgent', DueDate: '2027-01-20' },
  { id: 2, vehicleId: 7, description: 'Oil change', userMetric: 'Odometer', urgency: 'Urgent', dueOdometer: 2500, dueDistance: 600 }
]
createServer(async (req, res) => {
  if (req.url === '/api/authz/auth-request') {
    if (req.headers.cookie === 'session=unavailable') return res.writeHead(502).end()
    if (req.headers.cookie === 'session=member') {
      return res.writeHead(200, { 'Remote-User': 'fixture', 'Remote-Groups': 'users,admins' }).end()
    }
    if (req.headers.cookie === 'session=outsider') {
      return res.writeHead(200, { 'Remote-User': 'guest', 'Remote-Groups': 'users' }).end()
    }
    return res.writeHead(401).end()
  }
  if (req.url === '/') return res.end('ready')
  if (req.headers['x-api-key'] !== 'test-key') return res.writeHead(401).end()
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname === '/prefix/images/tourer.png') {
    const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2WsAAAAASUVORK5CYII='
    return res.writeHead(200, { 'Content-Type': 'image/png' }).end(Buffer.from(pixel, 'base64'))
  }
  const reminder = /^\/prefix\/api\/vehicle\/reminders(?:\/(add|update|delete))?$/.exec(url.pathname)
  if (reminder) {
    if (req.headers['culture-invariant'] !== 'true') return res.writeHead(400).end()
    const vehicleId = url.searchParams.get('vehicleId')
    if (req.method === 'GET') return res.end(JSON.stringify(reminders.filter(row => String(row.vehicleId ?? row.VehicleId) === vehicleId)))
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const form = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()))
    if (req.method === 'POST' && reminder[1] === 'add' && vehicleId) {
      const row = { ...form, vehicleId, id: ++reminderId, userMetric: form.metric, urgency: 'NotUrgent' }
      reminders.push(row)
      return res.end(JSON.stringify({ success: true, additionalData: { recordId: row.id } }))
    }
    const id = Number(form.id ?? url.searchParams.get('id'))
    const index = reminders.findIndex(row => Number(row.id ?? row.Id) === id)
    if (index < 0) return res.writeHead(404).end()
    if (req.method === 'PUT' && reminder[1] === 'update') {
      reminders[index] = { ...reminders[index], ...form, userMetric: form.metric }
    } else if (req.method === 'DELETE' && reminder[1] === 'delete') reminders.splice(index, 1)
    else return res.writeHead(405).end()
    return res.end(JSON.stringify({ success: true }))
  }
  if (url.pathname === '/prefix/api/vehicle/odometerrecords/latest') return res.end('1900')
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
    if (!form.vehicleId || !/^(?:\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})$/.test(form.date)) return res.writeHead(400).end()
    const key = form.vehicleId + match[1]
    const rows = records.get(key) ?? []
    if (form.notes?.startsWith('Normalize on read: ')) form.notes = form.notes.slice('Normalize on read: '.length)
    rows.push({ ...form, id: rows.length + 1 })
    records.set(key, rows)
    if (match[1] === 'service' && form.description?.startsWith('Maintenance recovery ')) return req.socket.destroy()
    return res.end(match[1] === 'service' ? JSON.stringify({ success: true, additionalData: { recordId: rows.length } }) : 'true')
  }
  if (req.url !== '/prefix/api/vehicles' || req.method !== 'GET') return res.writeHead(404).end()
  res.end(await readFile(new URL('garage.json', fixtures)))
}).listen(Number(process.env.WRENCH_TEST_UPSTREAM_PORT ?? 4192), '127.0.0.1')
