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
