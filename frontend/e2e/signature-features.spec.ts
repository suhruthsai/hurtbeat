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
