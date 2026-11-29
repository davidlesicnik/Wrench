import { devices, expect, test } from '@playwright/test'

for (const [device, theme] of [['iPhone 13', 'ios'], ['Pixel 7', 'android']]) {
  test.describe(device, () => {
    const { userAgent, viewport, hasTouch } = devices[device]
    test.use({ userAgent, viewport, hasTouch })

    test('adapts the garage and expense form to the device', async ({page}) => {
      await page.goto('/')
      await expect(page.locator('html')).toHaveAttribute('data-platform', theme)
      const card = page.getByRole('link', {name:/Example Tourer/})
      await expect(card).toBeVisible()
      await expect(page.locator('.garage-list').first()).toHaveCSS('display', theme === 'ios' ? 'block' : 'grid')
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({colorScheme})
        await expect(page.locator('html')).toHaveCSS('background-color', colorScheme === 'light'
          ? (theme === 'ios' ? 'rgb(242, 242, 247)' : 'rgb(243, 245, 242)')
          : (theme === 'ios' ? 'rgb(0, 0, 0)' : 'rgb(18, 24, 21)'))
      }
      await card.click()
      await page.getByRole('button', {name:'Add expense'}).click()
      await expect(page.getByLabel('Total cost')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
  })
}

test('switches platform themes and remembers the choice after reload', async ({page}) => {
  await page.goto('/')
  const picker = page.getByRole('combobox', {name: 'Theme', exact: true})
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
  await page.getByRole('combobox', {name:'Theme'}).selectOption('ios')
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
