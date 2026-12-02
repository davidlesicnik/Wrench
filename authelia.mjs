import { createHash } from 'node:crypto'

function configuredOrigin(name) {
  const url = new URL(process.env[name])
  const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost'
  if (url.href !== url.origin + '/' || !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) {
    throw new Error(name + ' must be an HTTPS origin (HTTP is allowed on localhost).')
  }
  return url.origin
}

const publicOrigin = configuredOrigin('WRENCH_PUBLIC_URL')
const portal = configuredOrigin('AUTHELIA_URL')
const group = process.env.AUTHELIA_GROUP?.trim()
if (!group) throw new Error('Set AUTHELIA_GROUP to the group allowed to use the garage.')

export async function authorize(req, res) {
  const read = req.method === 'GET' || req.method === 'HEAD'
  if (!read && req.headers.origin !== publicOrigin) {
    res.writeHead(403).end()
    return false
  }
  if (!req.url.startsWith('/')) {
    res.writeHead(400).end()
    return false
  }

  const target = new URL(publicOrigin + req.url)
  try {
    const response = await fetch(portal + '/api/authz/auth-request', {
      headers: {
        Cookie: req.headers.cookie ?? '',
        'X-Original-URL': target.href,
        'X-Original-Method': req.method
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(5000)
    })
    await response.body?.cancel()
    const cookies = response.headers.getSetCookie()
    if (cookies.length) res.setHeader('Set-Cookie', cookies)
    if (response.status === 200) {
      const groups = response.headers.get('Remote-Groups')?.split(',').map(value => value.trim())
      const user = response.headers.get('Remote-User')
      if (user && groups?.includes(group)) {
        const account = createHash('sha256').update(JSON.stringify([portal, user])).digest('hex')
        res.setHeader('X-Wrench-Account', account)
        return true
      }
      res.writeHead(403, { 'X-Wrench-Auth': 'required' }).end()
    } else if (response.status === 401 && read && req.headers.accept?.includes('text/html') && !target.pathname.startsWith('/api/')) {
      const login = new URL(portal)
      login.searchParams.set('rd', target.href)
      res.writeHead(302, { Location: login.href }).end()
    } else {
      const status = [401, 403].includes(response.status) ? response.status : 503
      res.writeHead(status, { 'X-Wrench-Auth': 'required' }).end()
    }
  } catch {
    res.writeHead(503, { 'X-Wrench-Auth': 'unavailable' }).end()
  }
  return false
}
