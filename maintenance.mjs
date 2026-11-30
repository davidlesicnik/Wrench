import { requestUpstream } from './upstream.mjs'
import { formFor } from './expenses.mjs'

const decimalSeparator = process.env.LUBELOGGER_DECIMAL_SEPARATOR === ',' ? ',' : '.'
const schedule = ['metric', 'dueDate', 'dueOdometer']
const fields = ['description', 'metric', 'dueDate', 'dueOdometer', 'notes', 'tags']
const integer = value => /^\d+$/.test(String(value)) && Number(value) <= 2147483647
const date = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
  value >= '0002-01-01' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value

function values(row, upstream = false) {
  const get = name => row?.[name] ?? row?.[name[0].toUpperCase() + name.slice(1)]
  const metric = ['Date', 'Odometer', 'Both'].find(item =>
    item.toLowerCase() === String((upstream && get('userMetric')) || get('metric')).toLowerCase())
  const dueDate = metric === 'Odometer' ? null : upstream ? String(get('dueDate')).slice(0, 10) : get('dueDate')
  const dueOdometer = metric === 'Date' ? null : get('dueOdometer')
  const description = String(get('description') ?? '').trim() || (upstream ? 'Maintenance reminder' : '')
  if (!description || !metric || (metric !== 'Odometer' && !date(dueDate)) ||
    (metric !== 'Date' && !integer(dueOdometer))) return null
  return { description, metric, dueDate, dueOdometer: dueOdometer === null ? null : Number(dueOdometer),
    notes: String(get('notes') ?? ''), tags: String(get('tags') ?? '') }
}

function json(res, status, data) {
  return res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
}

async function bodyOf(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 32768) return null
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()) } catch { return null }
}

const writes = new Map()
async function serialize(key, run) {
  const result = (writes.get(key) ?? Promise.resolve()).catch(() => {}).then(run)
  writes.set(key, result)
  try { return await result } finally { if (writes.get(key) === result) writes.delete(key) }
}

export async function maintenance(req, res, vehicle, resource, reminder, base, apiKey, scope) {
  if (req.headers['x-wrench-garage'] !== undefined && req.headers['x-wrench-garage'] !== scope) {
    return json(res, 412, { message: 'This work belongs to a different garage.' })
  }
  const headers = { 'x-api-key': apiKey, 'culture-invariant': 'true' }
  const upstream = (path, query = {}, method = 'GET', body) => {
    const url = new URL('api/vehicle/' + path, base)
    url.search = new URLSearchParams(query)
    return requestUpstream(url, { method, headers, body })
  }
  const proxyStatus = response => [400, 401, 403, 404, 405, 422].includes(response.status) ? response.status : 502
  const get = async path => {
    const response = await upstream(path, { vehicleId: vehicle })
    return response.ok ? { data: await response.json() } : { status: proxyStatus(response) }
  }
  const write = async (path, query, method, form, needsReceipt = false) => {
    const response = await upstream(path, query, method, form)
    if (!response.ok) return json(res, proxyStatus(response), {})
    const receipt = await response.json()
    const success = receipt?.success ?? receipt?.Success
    const additional = receipt?.additionalData ?? receipt?.AdditionalData
    const id = additional?.recordId ?? additional?.RecordId
    if (success === false) return json(res, 422, {})
    if (success !== true || (needsReceipt && !(integer(id) && Number(id) > 0))) return json(res, 502, {})
    return json(res, 200, { id: id == null ? null : Number(id) })
  }
  try {
    if (req.method === 'GET' && !reminder) {
      const paths = { reminders: 'reminders', odometer: 'odometerrecords/latest', 'maintenance-service': 'servicerecords' }
      const result = await get(paths[resource])
      return json(res, result.status ?? 200, result.data ?? {})
    }
    const allowed = reminder ? req.method === 'PUT' : req.method === 'POST' && resource !== 'odometer'
    if (!allowed) return res.writeHead(405).end()
    if (req.headers['content-type'] !== 'application/json' || req.headers['sec-fetch-site'] === 'cross-site' ||
        req.headers['x-wrench-garage'] !== scope) return res.writeHead(415).end()
    const input = await bodyOf(req)
    if (!input || typeof input !== 'object') return res.writeHead(400).end()
    if (resource === 'maintenance-service') {
      const form = formFor({ ...input, type: 'Service' }, vehicle)
      if (!form || !integer(input.odometer)) return res.writeHead(400).end()
      form.set('date', input.date)
      form.set('cost', String(input.cost).replace('.', decimalSeparator))
      return await write('servicerecords/add', { vehicleId: vehicle }, 'POST', form, true)
    }
    const target = input.target === null && reminder ? null : values(input.target)
    if (target === null && input.target !== null || !reminder && !target) return res.writeHead(400).end()
    const form = record => new URLSearchParams(fields.flatMap(field => record[field] == null ? [] : [[field, record[field]]]))
    if (!reminder) return await write('reminders/add', { vehicleId: vehicle }, 'POST', form(target))

    const original = values(input.original)
    if (!original) return res.writeHead(400).end()
    return await serialize(reminder, async () => {
      const result = await get('reminders')
      if (result.status) return json(res, result.status, {})
      const row = result.data.find(row => String(row.id ?? row.Id) === reminder)
      if (!row) return json(res, target ? 409 : 200, { removed: true })
      const current = values(row, true)
      if (!current || String(row.vehicleId ?? row.VehicleId) !== vehicle) return json(res, 502, {})
      const changed = target ? fields.filter(field => original[field] !== target[field]) : fields
      // A schedule's metric determines which targets are meaningful.
      const scheduleChanged = changed.some(field => schedule.includes(field))
      if (target && scheduleChanged && (original.metric !== target.metric || current.metric !== original.metric)) {
        for (const field of schedule) if (!changed.includes(field)) changed.push(field)
      }
      const baseline = values(input.approved) ?? original
      const overlaps = changed.some(field => baseline[field] !== current[field] && (!target || target[field] !== current[field]))
      const alreadyApplied = target && changed.every(field => target[field] === current[field])
      if (alreadyApplied) return json(res, 200, {})
      if (overlaps) return json(res, 409, { current })
      if (!target) return await write('reminders/delete', { id: reminder }, 'DELETE')
      const merged = { ...current }
      for (const field of changed) merged[field] = target[field]
      if (!values(merged)) return json(res, 409, {})
      const parameters = form(merged)
      parameters.set('id', reminder)
      return await write('reminders/update', {}, 'PUT', parameters)
    })
  } catch {
    return json(res, 502, {})
  }
}
