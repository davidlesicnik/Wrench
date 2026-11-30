import { requestUpstream } from './upstream.mjs'
import { createHash } from 'node:crypto'
import { maintenance } from './maintenance.mjs'
import { expenses } from './expenses.mjs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const apiKey = process.env.LUBELOGGER_API_KEY?.trim()
const base = new URL(process.env.LUBELOGGER_URL)
if (!apiKey || !['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
  throw new Error('Set LUBELOGGER_URL and LUBELOGGER_API_KEY in Compose.')
}
base.pathname = base.pathname.replace(/\/*$/, '/')
const scope = createHash('sha256').update(base.href + '\n' + apiKey).digest('hex')
const endpoint = new URL('api/vehicles', base)

let photoUrls = new Map()

function resolvePhoto(location) {
  if (typeof location !== 'string' || !location.trim()) return null
  try {
    const url = new URL(location.trim().replace(/^\/(?!\/)/, ''), base)
    if (url.origin !== base.origin || url.username || url.password || /\/defaults\/noimage\.png$/i.test(url.pathname)) return null
    return url
  } catch { return null }
}

createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  const match = /^\/api\/vehicles\/([1-9]\d*)\/expenses$/.exec(req.url)
  if (match) return expenses(req, res, match[1], base, apiKey)
  const maintenanceRoute = /^\/api\/vehicles\/([1-9]\d*)\/(reminders|odometer|maintenance-service)(?:\/([1-9]\d*))?$/.exec(req.url)
  if (maintenanceRoute && (!maintenanceRoute[3] || maintenanceRoute[2] === 'reminders')) {
    return maintenance(req, res, maintenanceRoute[1], maintenanceRoute[2], maintenanceRoute[3], base, apiKey, scope)
  }
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end()
  if (req.url === '/api/manage-lubelogger') return res.writeHead(302, { Location: base.href }).end()
  const photo = /^\/api\/vehicles\/([1-9]\d*)\/photo$/.exec(req.url)
  if (photo) {
    const url = photoUrls.get(photo[1])
    if (!url) return res.writeHead(404).end()
    try {
      const response = await requestUpstream(url, { headers: { 'x-api-key': apiKey } })
      const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
      if (!response.ok || !['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/bmp'].includes(type)) return res.writeHead(404).end()
      res.writeHead(200, { 'Content-Type': type }).end(Buffer.from(await response.arrayBuffer()))
    } catch { res.writeHead(502).end() }
    return
  }
  if (req.url === '/api/vehicles') {
    res.setHeader('X-Wrench-Garage', scope)
    try {
      const upstream = await requestUpstream(endpoint, {
        headers: { 'x-api-key': apiKey }
      })
      if (!upstream.ok) return res.writeHead([401, 403].includes(upstream.status) ? upstream.status : 502).end()
      const vehicles = await upstream.json()
      if (!Array.isArray(vehicles)) return res.writeHead(502).end()
      const nextPhotos = new Map()
      const garage = vehicles.map(({ imageLocation, ...vehicle }) => {
        const url = resolvePhoto(imageLocation)
        if (url) nextPhotos.set(String(vehicle.id), url)
        return { ...vehicle, photoUrl: url ? '/api/vehicles/' + vehicle.id + '/photo' : null }
      })
      photoUrls = nextPhotos
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(garage))
    } catch {
      res.writeHead(502).end()
    }
    return
  }
  const path = req.url?.split('?')[0]
  const bundle = /^\/assets\/[\w.-]+\.(js|css)$/.exec(path)
  const staticType = bundle ? (bundle[1] === 'js' ? 'text/javascript' : 'text/css')
    : path === '/maintenance-worker.js' ? 'text/javascript'
    : path === '/manifest.webmanifest' ? 'application/manifest+json'
      : /^\/icons\/wrench-(192|512)\.png$/.test(path) ? 'image/png' : null
  if (!staticType && !['/', '/login', '/garage'].includes(path) && !/^\/vehicles\/[1-9]\d*\/(home|expenses|stats|maintenance)$/.test(path)) return res.writeHead(404).end()
  try {
    const body = await readFile(new URL('dist' + (staticType ? path : '/index.html'), import.meta.url))
    const type = staticType ?? 'text/html'
    res.writeHead(200, { 'Content-Type': type.startsWith('image/') ? type : type + '; charset=utf-8' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
}).listen(Number(process.env.PORT || 8080), process.env.HOST || '0.0.0.0')
