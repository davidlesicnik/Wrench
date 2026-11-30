import { devices, expect, test } from '@playwright/test'

for (const [device, theme] of [['iPhone 13', 'ios'], ['Pixel 7', 'android']]) {
  test.describe(device, () => {
    const { userAgent, viewport, hasTouch } = devices[device]
    test.use({ userAgent, viewport, hasTouch })

    test('uses the same theme and modal editor on Home and Expenses', async ({page}) => {
      await page.goto('/')
      await expect(page.locator('html')).toHaveAttribute('data-platform', theme)
      const card = page.getByRole('link', {name:/Example Tourer/})
      await expect(card).toBeVisible()
      await expect(page.locator('.garage-list').first()).toHaveCSS('display', theme === 'ios' ? 'block' : 'grid')
      await card.click()
      const tabs = page.getByRole('navigation', { name: 'Main navigation' })
      for (const panel of ['Home', 'Expenses']) {
        await tabs.getByRole('link', { name: panel }).click()
        await expect(page.getByRole('heading', { name: panel, exact: true, level: 1 })).toBeVisible()
        await expect(page.getByText('2021 Example Tourer', { exact: true })).toBeVisible()
        await expect(page.getByRole('link', { name: 'My vehicles' })).toBeVisible()
        const add = page.getByRole('button', { name: 'Add expense' })
        await expect(add).toHaveCSS('position', 'fixed')
        await add.click()
        const sheet = page.getByRole('dialog', { name: 'Add expense' })
        expect(await sheet.evaluate(el => el.matches(':modal'))).toBe(true)
        await expect(sheet.getByLabel('Total cost')).toBeVisible()
        await sheet.getByRole('button', { name: 'Cancel' }).click()
        await expect(add).toBeFocused()
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      }
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({colorScheme})
        await expect(page.locator('html')).toHaveCSS('background-color', colorScheme === 'light'
          ? 'rgb(246, 247, 252)' : 'rgb(21, 25, 33)')
      }
    })
  })
}

test('switches garage layouts and remembers the choice after reload', async ({page}) => {
  await page.goto('/')
  const picker = page.getByRole('combobox', {name: 'Garage layout', exact: true})
  const root = page.locator('html')
  const automatic = await root.getAttribute('data-platform')
  await expect(picker).toHaveValue('auto')
  await picker.selectOption('ios')
  await expect(root).toHaveAttribute('data-platform', 'ios')
  await page.reload()
  await expect(picker).toHaveValue('ios')
  await expect(root).toHaveAttribute('data-platform', 'ios')
  await picker.selectOption('android')
  await expect(root).toHaveAttribute('data-platform', 'android')
  await picker.selectOption('auto')
  await expect(root).toHaveAttribute('data-platform', automatic!)
})

test('iOS garage segments and modal expense editor work with keyboard navigation', async ({page}) => {
  await page.goto('/')
  await page.getByRole('combobox', {name:'Garage layout'}).selectOption('ios')
  await page.getByRole('button', {name:/Sold/}).click()
  await expect(page.getByText('Example Classic')).toBeVisible()
  await expect(page.getByText('Example Tourer')).toHaveCount(0)
  await page.getByRole('button', {name:/Owned/}).click()
  await page.getByRole('link', {name:/Example Tourer/}).click()
  const add = page.getByRole('button', {name:'Add expense'})
  await add.click()
  const sheet = page.getByRole('dialog', {name:'Add expense'})
  await expect(sheet).toBeVisible()
  expect(await sheet.evaluate(el => el.matches(':modal'))).toBe(true)
  await expect(sheet.getByRole('button', {name:'Save expense'})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  await expect(add).toBeFocused()
  await add.click()
  await sheet.getByRole('button', {name:'Cancel'}).click()
  await expect(sheet).toHaveCount(0)
})
