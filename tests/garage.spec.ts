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

test('keeps the bottom navigation fixed and switches vehicle tabs', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  const expenses = navigation.getByRole('link', { name: 'Expenses' })
  await expect(navigation.locator('svg[aria-hidden="true"]')).toHaveCount(4)
  const icon = await expenses.locator('svg').boundingBox()
  const label = await expenses.getByText('Expenses', { exact: true }).boundingBox()
  expect(icon!.y + icon!.height).toBeLessThan(label!.y)
  for (const name of ['Home', 'Stats', 'Maintenance']) {
    await expect(navigation.getByRole('button', { name })).toBeDisabled()
  }
  await expenses.click()
  await expect(page).toHaveURL(/\/garage$/)
  await expect(expenses).toHaveAttribute('aria-current', 'page')
  const vehicle = page.getByRole('link', { name: /Example Volt/ })
  await vehicle.scrollIntoViewIfNeeded()
  expect(await navigation.evaluate(el => el.getBoundingClientRect().bottom)).toBe(568)
  await vehicle.click()
  await expect(expenses).toHaveAttribute('href', '/vehicles/2/expenses')
  const home = navigation.getByRole('link', { name: 'Home' })
  await expect(home).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible()
  await expenses.click()
  await expect(expenses).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'Expenses' })).toBeVisible()
  await home.click()
  await expect(home).toHaveAttribute('aria-current', 'page')
})
