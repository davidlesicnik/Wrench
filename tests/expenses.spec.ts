import { test, expect } from '@playwright/test'

for (const type of ['Fuel', 'Service', 'Repair', 'Upgrade', 'Tax']) {
  test('adds a vehicle-specific ' + type + ' expense', async ({page, browserName}) => {
    const note = browserName + ' ' + type + ' receipt'
    await page.goto('/')
    await page.getByRole('link', {name:/Example Tourer/}).click()
    await page.getByRole('button', {name:'Add expense'}).click()
    await page.getByLabel('Expense type').selectOption(type)
    await page.getByLabel('Total cost').fill('12.34')
    if (type !== 'Tax') await page.getByLabel('Odometer or hours').fill('100')
    if (type === 'Fuel') await page.getByLabel('Fuel consumed').fill('2.345')
    else await page.getByLabel('Description').fill('Fixture entry')
    await page.getByLabel('Notes').fill(note)
    await page.getByRole('button', {name:'Save expense'}).click()
    await expect(page.getByRole('status').filter({ hasText: 'Expense saved.' })).toBeVisible()
    await page.getByRole('link', { name: 'View all' }).click()
    await expect(page.getByText(note, {exact:true})).toBeVisible()
    await page.reload()
    await expect(page.getByText(note, {exact:true})).toBeVisible()
    await page.getByRole('link', {name:/My vehicles/}).click()
    await page.getByRole('link', {name:/Example Volt/}).click()
    await page.getByRole('link', { name: 'View all' }).click()
    await expect(page.getByText('No expenses yet.')).toBeVisible()
  })
}

test('keeps a rejected entry editable and prevents resubmission after an unconfirmed save', async ({ page }) => {
  let writes = 0
  await page.route('**/api/vehicles/7/expenses', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    writes++
    if (writes === 1) return route.fulfill({ status: 422 })
    return route.abort()
  })
  await page.goto('/vehicles/7/expenses')
  const add = page.getByRole('button', { name: 'Add expense' })
  await add.click()
  const sheet = page.getByRole('dialog', { name: 'Add expense' })
  await sheet.getByLabel('Expense type').selectOption('Tax')
  await sheet.getByLabel('Total cost').fill('12.34')
  await sheet.getByLabel('Description').fill('Registration')
  const save = sheet.getByRole('button', { name: 'Save expense' })
  await save.click()
  await expect(sheet.getByRole('alert')).toContainText('expense was rejected')
  await expect(save).toBeEnabled()
  await expect(sheet.getByLabel('Description')).toHaveValue('Registration')

  await save.click()
  await expect(sheet.getByRole('alert')).toContainText('Save could not be confirmed')
  await expect(save).toBeDisabled()
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(add).toBeFocused()
  expect(writes).toBe(2)
})

test('a save from a previous screen leaves a newer draft open', async ({ page }) => {
  let releaseSave!: () => void
  const saveGate = new Promise<void>(resolve => { releaseSave = resolve })
  await page.route('**/api/vehicles/7/expenses', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    await saveGate
    await route.fulfill({ status: 200 })
  })
  await page.goto('/vehicles/7/home')
  await page.getByRole('link', { name: 'Expenses' }).click()
  const add = page.getByRole('button', { name: 'Add expense' })
  await add.click()
  const editor = page.getByRole('dialog', { name: 'Add expense' })
  await editor.getByLabel('Expense type').selectOption('Tax')
  await editor.getByLabel('Total cost').fill('12.34')
  await editor.getByLabel('Description').fill('Previous screen')
  const request = page.waitForRequest(req => req.method() === 'POST')
  await editor.getByRole('button', { name: 'Save expense' }).click()
  await request

  await page.goBack()
  await add.click()
  await editor.getByLabel('Notes').fill('New draft')
  const refreshed = page.waitForResponse(response =>
    response.url().endsWith('/api/vehicles/7/expenses') && response.request().method() === 'GET')
  releaseSave()
  await refreshed
  await expect(editor.getByLabel('Notes')).toHaveValue('New draft')
})
