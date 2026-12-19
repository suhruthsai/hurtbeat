import { expect, test } from '@playwright/test'

import { descriptionField, fillSymptom, logSymptom, openPatient, tableDescriptions, tapBodyArea, uniquePatientId } from './helpers'

test.beforeEach(async ({ page }) => {
  await openPatient(page, uniquePatientId())
})

test('rhythm strip: today appears as a bar and filters the log', async ({ page }) => {
  await logSymptom(page, 'Throbbing headache', 8)
  await logSymptom(page, 'Light sensitivity', 4)

  const strip = page.getByRole('group', { name: /daily rhythm/i })
  const today = strip.getByRole('button', { name: /average 6\.0, moderate, 2 entries/ })
  await expect(today).toBeVisible()
  await expect(strip.getByRole('button', { name: /nothing logged/ }).first()).toBeDisabled()

  await today.click()
  await expect(today).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/Showing .* only/)).toBeVisible()
  await expect(tableDescriptions(page)).toHaveCount(2)

  await page.getByRole('button', { name: 'Show all entries' }).click()
  await expect(page.getByText(/Showing .* only/)).toHaveCount(0)
})

test('body map: location is saved, shown in the log, insights and report', async ({ page }) => {
  await fillSymptom(page, 'Aching lower back after lifting', 6)
  await tapBodyArea(page, 'Lower back')
  await page.getByRole('button', { name: 'Save entry' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Logged “Aching lower back after lifting”' })).toBeVisible()

  // shown under the description in the log, form reset afterwards
  await expect(page.locator('.log-table__area')).toHaveText(['Lower back'])
  await expect(page.getByRole('radio', { name: 'Not specified' })).toBeChecked()

  const insights = page.getByRole('region', { name: 'Insights' })
  await expect(insights.getByText('Lower back is the most affected area')).toBeVisible()

  await page.getByRole('button', { name: 'Doctor report' }).click()
  await expect(page.getByRole('img', { name: 'Where symptoms are felt: Lower back 1' })).toBeVisible()
})

test('body map: keyboard users choose an area with the arrow keys', async ({ page }) => {
  await page.getByRole('radio', { name: 'Not specified' }).focus()
  await page.keyboard.press('ArrowDown')

  await expect(page.getByRole('radio', { name: 'Head' })).toBeChecked()
  await expect(page.locator('.body-map__figures')).toHaveClass(/has-focus/)
})

test('body map: tapping the figure selects an area on both views', async ({ page }) => {
  const backView = page.locator('.body-map svg').nth(1)
  await backView.locator('path', { has: page.locator('title', { hasText: 'Upper back' }) }).click()

  await expect(page.getByRole('radio', { name: 'Upper back' })).toBeChecked()
  await expect(page.locator('.body-map__status strong')).toHaveText('Upper back')
})

test('recent chips refill both the description and the location', async ({ page }) => {
  await fillSymptom(page, 'Stiff neck in the morning', 4)
  await tapBodyArea(page, 'Neck')
  await page.getByRole('button', { name: 'Save entry' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Logged' })).toBeVisible()

  await page.getByRole('group', { name: /log a recent symptom again/i }).getByRole('button', { name: 'Stiff neck in the morning' }).click()

  await expect(descriptionField(page)).toHaveValue('Stiff neck in the morning')
  await expect(page.getByRole('radio', { name: 'Neck' })).toBeChecked()
})

test('low-light choice persists across reloads', async ({ page }) => {
  const toggle = page.getByRole('button', { name: 'Low-light' })
  const startedDark = (await toggle.getAttribute('aria-pressed')) === 'true'

  await toggle.click()
  const expected = startedDark ? 'light' : 'dark'
  await expect(page.locator('html')).toHaveAttribute('data-theme', expected)

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', expected)
})

/** Screen point for a viewBox point on the front figure (viewBox 0 0 100 228). */
async function frontFigurePoint(page: import('@playwright/test').Page, x: number, y: number) {
  const svg = page.locator('.body-map svg').first()
  await svg.scrollIntoViewIfNeeded()
  const box = (await svg.boundingBox())!
  return { x: box.x + (x / 100) * box.width, y: box.y + (y / 228) * box.height }
}

test('body map: a click in the gap beside an arm still picks the arm', async ({ page }) => {
  // The arms are only a few pixels wide; the gap next to them used to do nothing.
  const point = await frontFigurePoint(page, 14, 70)
  await page.mouse.move(point.x, point.y)
  await expect(page.locator('.body-map svg').first().locator('path.is-hovered')).toHaveCount(1)

  await page.mouse.click(point.x, point.y)

  await expect(page.locator('.body-map__status strong')).toHaveText('Right arm')
})

test.describe('body map on a touchscreen phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })

  test('a fingertip tap near the neck picks the neck', async ({ page }) => {
    const point = await frontFigurePoint(page, 59, 34)

    await page.touchscreen.tap(point.x, point.y)

    await expect(page.locator('.body-map__status strong')).toHaveText('Neck')
  })
})

test('body map: tapping a part starts the description, ready to type', async ({ page }) => {
  await tapBodyArea(page, 'Head')

  const description = descriptionField(page)
  await expect(description).toHaveValue('Head: ')
  await expect(description).toBeFocused()

  await page.keyboard.type('throbbing pain')
  await page.getByRole('radio', { name: /^6 —/ }).check()
  await page.getByRole('button', { name: 'Save entry' }).click()

  await expect(page.getByRole('status').filter({ hasText: 'Logged “Head: throbbing pain”' })).toBeVisible()
  await expect(tableDescriptions(page).last()).toContainText('Head: throbbing pain')
  await expect(page.locator('.log-table__area').last()).toHaveText('Head')
})
