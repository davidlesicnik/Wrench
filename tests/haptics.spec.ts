import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const vibrations: (number | number[])[] = []
    Object.defineProperty(window, 'vibrations', { value: vibrations })
    Object.defineProperty(navigator, 'vibrate', { value: (pattern: number | number[]) => {
      vibrations.push(pattern)
      return true
    } })
  })
})

test('gives feedback on selection changes and remembers when haptics are off', async ({ page }) => {
  await page.goto('/vehicles/7/home')
  const vibrations = () => page.evaluate(() => Reflect.get(window, 'vibrations'))
  await page.getByRole('link', { name: 'Home', exact: true }).click()
  expect(await vibrations()).toEqual([])
  await page.getByRole('link', { name: 'Expenses', exact: true }).click()
  expect(await vibrations()).toEqual([8])
  await page.getByRole('combobox', { name: 'Category' }).selectOption('Service')
  await expect.poll(vibrations).toEqual([8, 8])

  await page.getByRole('link', { name: 'My vehicles' }).click()
  const setting = page.getByRole('switch', { name: 'Haptic feedback' })
  await expect(setting).toBeChecked()
  await setting.click()
  await page.goto('/vehicles/7/home')
  await page.getByRole('link', { name: 'Stats', exact: true }).click()
  const mileage = page.getByRole('button', { name: 'Mileage', exact: true })
  await mileage.click()
  await expect(mileage).toHaveAttribute('aria-pressed', 'true')
  expect(await vibrations()).toEqual([])
})

test('distinguishes a rejected save from a successful save', async ({ page }) => {
  let attempts = 0
  await page.route('**/api/vehicles/7/expenses', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    await route.fulfill({ status: ++attempts === 1 ? 422 : 200 })
  })
  await page.goto('/vehicles/7/expenses')
  await page.getByRole('button', { name: 'Add expense' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add expense' })
  await sheet.getByLabel('Expense type').selectOption('Tax')
  await sheet.getByLabel('Total cost').fill('12.34')
  await sheet.getByLabel('Description').fill('Registration')
  const save = sheet.getByRole('button', { name: 'Save expense' })
  await save.click()
  await expect(sheet.getByRole('alert')).toContainText('expense was rejected')
  await save.click()
  await expect(page.getByText('Expense saved.')).toBeVisible()
  expect(await page.evaluate(() => Reflect.get(window, 'vibrations'))).toEqual([8, [24, 40, 24], [10, 32, 16]])
})
