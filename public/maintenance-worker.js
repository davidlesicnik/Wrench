const shellName = 'wrench-shell-' + build.version
const accessName = 'wrench-offline-access-v1'
const accessKey = '/__wrench-offline/access'
const accessDuration = 7 * 24 * 60 * 60 * 1000
const photoMaxAge = 5 * 60 * 1000
const garagePath = '/api/vehicles'
const sessionPath = '/api/session'
const vehicleData = /^\/api\/vehicles\/[1-9]\d*\/(expenses|reminders|odometer|photo)$/
const appRoute = /^\/(?:garage|login|vehicles\/[1-9]\d*\/(?:home|expenses|stats|maintenance))?$/
const garageClients = new Map()

self.addEventListener('install', event => event.waitUntil((async () => {
  const shell = await caches.open(shellName)
  await shell.addAll(build.precache.map(path => new Request(path, { cache: 'reload', redirect: 'error' })))
  await self.skipWaiting()
})()))

self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) {
    if (name.startsWith('wrench-shell-') && name !== shellName) await caches.delete(name)
  }
  await self.clients.claim()
})()))

// Serialize lease changes so a delayed download cannot revive revoked access.
let accessChanges = Promise.resolve()
function changeAccess(run) {
  const pending = accessChanges.then(run)
  accessChanges = pending.catch(() => {})
  return pending
}

async function readAccess() {
  const cache = await caches.open(accessName)
  return (await cache.match(accessKey))?.json()
}

function identity(response) {
  const account = response.headers.get('X-Wrench-Account')
  const garage = response.headers.get('X-Wrench-Garage')
  return account && garage ? { account, garage } : null
}

function sameOwner(access, owner) {
  return access?.account === owner?.account && access?.garage === owner?.garage && Boolean(owner?.account)
}

const dataName = access => 'wrench-offline-data-' + access.account + '-' + access.garage

async function notifyAccessChanged() {
  for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage('wrench-offline-access-changed')
}

async function revokeAccess() {
  garageClients.clear()
  const access = await readAccess()
  if (!access) return
  await (await caches.open(accessName)).delete(accessKey)
  await caches.delete(dataName(access))
  await notifyAccessChanged()
}

async function storeAccess(access) {
  await (await caches.open(accessName)).put(accessKey, new Response(JSON.stringify(access)))
}

async function saveData(access, path, response) {
  const copy = response.clone()
  const headers = new Headers(copy.headers)
  headers.set('X-Wrench-Offline', '1')
  headers.set('X-Wrench-Saved-At', String(Date.now()))
  const cache = await caches.open(dataName(access))
  if (path.endsWith('/expenses')) {
    const history = await copy.json()
    const previous = history.missing.length ? await cache.match(path) : undefined
    if (previous) {
      const earlier = await previous.json()
      history.rows.push(...earlier.rows.filter(row => history.missing.includes(row.type)))
    }
    headers.delete('Content-Length')
    headers.delete('Content-Encoding')
    await cache.put(path, Response.json(history, { headers }))
    return
  }
  await cache.put(path, new Response(copy.body, { status: copy.status, headers }))
}

async function cachedResponse(request, path, navigation, owner) {
  const access = await readAccess().catch(() => undefined)
  if (!access?.ready || access.expires <= Date.now() || (owner && !sameOwner(access, owner))) return Response.error()
  const expected = request.headers.get('X-Wrench-Account')
  if (expected && (expected !== access.account || request.headers.get('X-Wrench-Garage') !== access.garage)) return Response.error()
  if (navigation || build.precache.includes(path)) {
    return (await (await caches.open(shellName)).match(navigation ? '/' : path)) ?? Response.error()
  }
  return (await (await caches.open(dataName(access))).match(path)) ?? Response.error()
}

async function handleFetch(request, path, navigation, garageClient) {
  const liveOnly = path === sessionPath
  if (request.headers.has('X-Wrench-Offline-Only')) return cachedResponse(request, path, navigation)
  let response
  try {
    response = await fetch(request)
  } catch {
    return liveOnly ? Response.error() : cachedResponse(request, path, navigation)
  }

  try {
    const owner = identity(response)
    if (!liveOnly && [502, 503, 504].includes(response.status) && !response.headers.has('X-Wrench-Auth')) {
      const fallback = await cachedResponse(request, path, navigation, owner)
      if (fallback.type !== 'error') return fallback
    }
    if ((navigation && (response.type === 'opaqueredirect' || [401, 403].includes(response.status))) ||
        (response.headers.has('X-Wrench-Auth') && [401, 403].includes(response.status))) {
      await changeAccess(revokeAccess)
    } else if (navigation && response.headers.has('X-Wrench-Account')) {
      await changeAccess(async () => {
        const access = await readAccess()
        if (access && access.account !== response.headers.get('X-Wrench-Account')) await revokeAccess()
      })
    } else if (owner && (liveOnly || path === garagePath || vehicleData.test(path))) {
      const ready = await changeAccess(async () => {
        const access = await readAccess()
        if (!access) return false
        if (!sameOwner(access, owner)) {
          await revokeAccess()
          return false
        }
        if (response.status === 404 && path.endsWith('/photo')) {
          await (await caches.open(dataName(access))).delete(path)
        }
        if (liveOnly || !response.ok) return false
        await saveData(access, path, response)
        if (path !== garagePath || !access.ready) return false
        await storeAccess({ ...access, expires: Date.now() + accessDuration })
        if (garageClient) {
          const clients = await self.clients.matchAll({ type: 'window' })
          const open = new Set(clients.map(client => client.id))
          for (const id of garageClients.keys()) if (!open.has(id)) garageClients.delete(id)
          garageClients.set(garageClient, owner)
        }
        return true
      })
      if (ready) {
        const headers = new Headers(response.headers)
        headers.set('X-Wrench-Offline-Ready', '1')
        return new Response(response.body, { status: response.status, headers })
      }
    }
  } catch {
    // A storage failure must not block a live request.
  }
  return response
}

function respondWithPhoto(event, path, owner) {
  const cached = cachedResponse(event.request, path, false, owner).catch(() => Response.error())
  const live = cached.then(response => {
    const savedAt = Number(response.headers.get('X-Wrench-Saved-At'))
    if (response.type === 'error' || Date.now() - savedAt >= photoMaxAge) {
      return handleFetch(event.request, path, false)
    }
  })
  event.waitUntil(live)
  event.respondWith(cached.then(response => response.type === 'error' ? live : response))
}

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || request.method !== 'GET') return
  const navigation = request.mode === 'navigate'
  const path = url.pathname
  if (navigation ? !appRoute.test(path) : !build.precache.includes(path) && path !== garagePath && path !== sessionPath && !vehicleData.test(path)) return
  const garageClient = path === garagePath && event.clientId
  if (garageClient) garageClients.delete(garageClient)
  // Use saved photos only after this document has loaded an authorized garage online.
  const owner = request.destination === 'image' && path.endsWith('/photo') && garageClients.get(event.clientId)
  if (owner) respondWithPhoto(event, path, owner)
  else event.respondWith(handleFetch(request, path, navigation, garageClient))
})

async function downloadGarage(expected) {
  const headers = { 'X-Wrench-Account': expected.account, 'X-Wrench-Garage': expected.garage }
  const response = await fetch(garagePath, { headers, cache: 'no-store', redirect: 'error' })
  const owner = identity(response)
  if (!response.ok || !sameOwner(owner, expected)) throw new Error('Sign in online to set up offline access.')
  const vehicles = await response.clone().json()
  const access = await changeAccess(async () => {
    const current = await readAccess()
    if (current && !sameOwner(current, owner)) await revokeAccess()
    const next = { ...owner, expires: Date.now() + accessDuration, ready: Boolean(current?.ready && sameOwner(current, owner)),
      download: crypto.randomUUID() }
    await saveData(next, garagePath, response)
    await storeAccess(next)
    return next
  })
  // Download each vehicle in turn to bound concurrent requests to LubeLogger.
  for (const vehicle of vehicles) {
    if (!Number.isInteger(vehicle.id) || vehicle.id < 1) continue
    const base = garagePath + '/' + vehicle.id
    const resources = ['expenses', 'reminders', 'odometer']
    if (vehicle.photoUrl) resources.push('photo')
    await Promise.all(resources.map(async resource => {
      const path = base + '/' + resource
      const result = await fetch(path, { headers, cache: 'no-store', redirect: 'error' }).catch(() => null)
      if (!result?.ok || !sameOwner(access, identity(result))) {
        if (resource === 'expenses' || resource === 'reminders') throw new Error('Some vehicle records could not be saved. Try again online.')
        return
      }
      await changeAccess(async () => {
        if ((await readAccess())?.download === access.download) await saveData(access, path, result)
      })
    }))
  }
  await changeAccess(async () => {
    const current = await readAccess()
    if (current?.download !== access.download) throw new Error('Offline access changed. Try again.')
    await storeAccess({ ...current, ready: true })
  })
}

let downloading
async function prepareOffline(owner) {
  if (downloading) {
    await downloading
  } else {
    downloading = (async () => {
      const current = await readAccess()
      if (!sameOwner(current, owner) || !current.ready || current.expires <= Date.now()) {
        await downloadGarage(owner)
      }
    })()
    try { await downloading } finally { downloading = undefined }
  }
  const current = await readAccess()
  return sameOwner(current, owner) && current.ready && current.expires > Date.now()
}

self.addEventListener('message', event => {
  const reply = event.ports[0]
  if (!reply || event.data?.type !== 'prepare-offline') return
  const { account, garage } = event.data
  if (typeof account !== 'string' || typeof garage !== 'string') return
  event.waitUntil(prepareOffline({ account, garage }).then(
    ready => reply.postMessage({ ready }),
    () => reply.postMessage({ ready: false })
  ))
})
