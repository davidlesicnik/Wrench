import { test, expect } from '@playwright/test'
import empty from './fixtures/lubelogger/empty.json' with { type: 'json' }

test('opens the configured garage on launch and reload', async ({ page }) => {
  const request = page.waitForRequest(req => req.url().endsWith('/api/vehicles'))
  await page.goto('/')
  expect(await (await request).headerValue('x-api-key')).toBeNull()
  await expect(page.getByText('Example Tourer')).toBeVisible()
  await expect(page.getByText('Example Volt')).toBeVisible()
  await expect(page.getByText('Example Classic')).toBeHidden()
  await page.getByText('Sold vehicles').click()
  await expect(page.getByText('Example Classic')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Example Tourer')).toBeVisible()
})

test('reports a rejected configured key and retries', async ({page}) => {
  await page.route('**/api/vehicles', route => route.fulfill({status:401}), {times:1})
  await page.goto('/garage')
  await expect(page.getByRole('alert')).toContainText('API key configured in Compose')
  await page.getByRole('button', {name:'Retry'}).click()
  await expect(page.getByText('Example Tourer')).toBeVisible()
})

test('renders an empty configured garage', async ({page}) => {
  await page.route('**/api/vehicles', route => route.fulfill({json:empty}))
  await page.goto('/login')
  await expect(page.getByText('Add a vehicle in LubeLogger to get started')).toBeVisible()
})

test('loads the authenticated car picture and falls back when it is unavailable', async ({page}) => {
  await page.goto('/')
  const car = page.getByRole('link', {name: /Example Tourer/})
  await expect.poll(() => car.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1)
  await expect(page.getByRole('link', {name:/Example Volt/}).locator('img')).toHaveCount(0)
  await page.route('**/api/vehicles/1/photo', route => route.fulfill({status:404}))
  await page.reload()
  await expect(car.locator('.placeholder')).toBeVisible()
})
