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
createServer(async (req, res) => {
  if (req.url === '/') return res.end('ready')
  if (req.headers['x-api-key'] !== 'test-key') return res.writeHead(401).end()
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname === '/prefix/images/tourer.png') {
    const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2WsAAAAASUVORK5CYII='
    return res.writeHead(200, { 'Content-Type': 'image/png' }).end(Buffer.from(pixel, 'base64'))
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
