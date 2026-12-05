import { expect, test } from '@playwright/test'

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`navigation and expense controls respect ${reducedMotion} motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion })
    await page.setViewportSize({ width: 390, height: 844 })
    const motionEnabled = reducedMotion === 'no-preference'

    await page.goto('/')
    const pauseEntrance = await page.addStyleTag({ content: '.vehicle-panel { animation-play-state: paused !important; }' })
    await page.getByRole('link', { name: /Example Tourer/ }).click()
    const vehicle = page.locator('.vehicle-panel')
    await expect(vehicle.getByRole('heading', { name: 'Example Tourer' })).toBeVisible()
    const entrance = await vehicle.evaluate(el => {
      const start = el.getBoundingClientRect().left
      const overflow = document.documentElement.scrollWidth - window.innerWidth
      el.getAnimations().forEach(animation => animation.finish())
      return { distance: start - el.getBoundingClientRect().left, overflow }
    })
    if (motionEnabled) expect(entrance.distance).toBeGreaterThanOrEqual(24)
    else expect(entrance.distance).toBe(0)
    expect(entrance.overflow).toBe(0)
    await pauseEntrance.evaluate(style => style.parentNode?.removeChild(style))

    await page.getByRole('link', { name: 'Expenses', exact: true }).click()
    const tab = page.locator('.expenses-content').locator('..')
    await expect(tab).toBeVisible()
    expect(await tab.evaluate(el => getComputedStyle(el).animationName !== 'none')).toBe(motionEnabled)

    const add = page.getByRole('button', { name: 'Add expense' })
    await add.click()
    const editor = page.getByRole('dialog', { name: 'Add expense' })
    await expect(editor).toBeVisible()
    expect(await editor.evaluate(el => parseFloat(getComputedStyle(el).transitionDuration) > 0)).toBe(motionEnabled)

    const full = editor.getByRole('switch', { name: 'Filled to full' })
    await expect(full).toBeChecked()
    if (!await full.evaluate(input => 'switch' in input)) {
      expect(await full.evaluate(input => parseFloat(getComputedStyle(input, '::before').transitionDuration) > 0))
        .toBe(motionEnabled)
    }
    await full.click()
    await expect(full).not.toBeChecked()
    await full.press('Space')
    await expect(full).toBeChecked()
    await page.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)
    await expect(add).toBeFocused()

    await page.getByRole('link', { name: 'My vehicles' }).click()
    const garage = page.getByRole('main')
    await expect(garage.getByRole('heading', { name: 'My vehicles' })).toBeVisible()
    expect(await garage.evaluate(el => getComputedStyle(el).animationName !== 'none')).toBe(motionEnabled)
  })
}

test('opening a vehicle URL directly shows the screen in place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/vehicles/7/expenses')
  const vehicle = page.getByRole('main')
  await expect(vehicle.getByRole('heading', { name: 'Expenses' })).toBeVisible()
  await expect(vehicle).toHaveCSS('animation-name', 'none')
})
