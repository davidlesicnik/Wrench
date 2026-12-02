import { authorize } from './authelia.mjs'
import { serveApi } from './api.mjs'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'

const dist = new URL('./dist/', import.meta.url)
const [html, worker, assets] = await Promise.all([
  readFile(new URL('index.html', dist)),
  readFile(new URL('maintenance-worker.js', dist), 'utf8'),
  readdir(new URL('assets/', dist))
])
const precache = ['/', '/manifest.webmanifest', '/icons/wrench-192.png', '/icons/wrench-512.png',
  ...assets.filter(asset => /^[\w.-]+\.(js|css)$/.test(asset)).sort().map(asset => '/assets/' + asset)]
const version = createHash('sha256').update(html).update(worker).update(JSON.stringify(precache)).digest('hex')
const workerScript = 'const build = ' + JSON.stringify({ version, precache }) + ';\n' + worker

createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (!await authorize(req, res)) return
  if (req.url.startsWith('/api/')) return serveApi(req, res)
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end()
  const path = req.url?.split('?')[0]
  const bundle = /^\/assets\/[\w.-]+\.(js|css)$/.exec(path)
  const staticType = bundle ? (bundle[1] === 'js' ? 'text/javascript' : 'text/css')
    : path === '/maintenance-worker.js' ? 'text/javascript'
    : path === '/manifest.webmanifest' ? 'application/manifest+json'
      : /^\/icons\/wrench-(192|512)\.png$/.test(path) ? 'image/png' : null
  if (!staticType && !['/', '/login', '/garage'].includes(path) && !/^\/vehicles\/[1-9]\d*\/(home|expenses|stats|maintenance)$/.test(path)) return res.writeHead(404).end()
  try {
    const body = path === '/maintenance-worker.js' ? workerScript
      : staticType ? await readFile(new URL(path.slice(1), dist)) : html
    const type = staticType ?? 'text/html'
    res.writeHead(200, { 'Content-Type': type.startsWith('image/') ? type : type + '; charset=utf-8' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
}).listen(Number(process.env.PORT || 8080), process.env.HOST || '0.0.0.0')
