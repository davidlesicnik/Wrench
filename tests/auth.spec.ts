import { test, expect } from '@playwright/test'

test('enforces Authelia on pages, assets, APIs, and writes', async ({ request, baseURL }) => {
  const anonymous = { Cookie: '', 'Remote-User': 'fixture', 'Remote-Groups': 'admins' }
  const page = await request.get('/vehicles/7/home', {
    headers: { ...anonymous, Accept: 'text/html' }, maxRedirects: 0
  })
  expect(page.status()).toBe(302)
  expect(new URL(page.headers().location).searchParams.get('rd')).toBe(baseURL + '/vehicles/7/home')
  for (const path of ['/manifest.webmanifest', '/api/vehicles', '/api/vehicles/7/photo']) {
    expect((await request.get(path, { headers: anonymous })).status()).toBe(401)
  }
  expect((await request.post('/api/vehicles/7/expenses', { headers: { ...anonymous, Origin: baseURL! } })).status()).toBe(401)
  expect((await request.get('/api/vehicles', { headers: { Cookie: 'session=outsider' } })).status()).toBe(403)
  expect((await request.post('/api/vehicles/7/expenses', { headers: { Origin: 'https://other.example' } })).status()).toBe(403)
  expect((await request.get('/api/vehicles', { headers: { Cookie: 'session=unavailable' } })).status()).toBe(503)
  expect((await request.get('/api/vehicles')).status()).toBe(200)
})
