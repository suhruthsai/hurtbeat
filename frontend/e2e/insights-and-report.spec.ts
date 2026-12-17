import { expect, test } from '@playwright/test'

import { logSymptom, openPatient, uniquePatientId } from './helpers'

test.describe('insights and doctor report', () => {
  test.beforeEach(async ({ page }) => {
    await openPatient(page, uniquePatientId())
  })

  test('insights update as symptoms are logged', async ({ page }) => {
    const insights = page.getByRole('region', { name: 'Insights' })
    await expect(insights.getByText('No insights yet')).toBeVisible()

    await logSymptom(page, 'Throbbing headache', 8)
    await logSymptom(page, 'Headache with nausea', 7)

    await expect(insights.getByText('Headache is the most frequent symptom')).toBeVisible()
    await expect(insights.getByText('2 severe entries in 30 days')).toBeVisible()
    await expect(insights.getByText('Not enough data to compare yet')).toBeVisible()
  })

  test('a red-flag symptom triggers an urgent safety prompt', async ({ page }) => {
    await logSymptom(page, 'Chest pain when climbing stairs', 6)

    await expect(page.getByRole('alert')).toContainText('call your local emergency number')
  })

  test('the doctor report summarises the period and prints cleanly', async ({ page }) => {
    await logSymptom(page, 'Dizziness when standing up', 9)
    await logSymptom(page, 'Mild headache', 3)

    await page.getByRole('button', { name: 'Doctor report' }).click()
    await expect(page).toHaveURL(/#\/report$/)

    const report = page.getByRole('article', { name: 'Symptom summary for my appointment' })
    await expect(report.getByRole('figure')).toBeVisible()
    await expect(report.getByRole('heading', { name: 'Most severe episodes' })).toBeVisible()
    await expect(report.getByRole('cell', { name: 'Dizziness when standing up' }).first()).toBeVisible()
    await expect(report.getByRole('heading', { name: /Full symptom log \(2 entries/ })).toBeVisible()

    await report.getByRole('textbox', { name: 'Questions or notes for my doctor' }).fill('Is this related to my blood pressure?')

    // In print, controls disappear and the typed notes are printed instead.
    await page.emulateMedia({ media: 'print' })
    await expect(page.getByRole('button', { name: 'Print / Save as PDF' })).toBeHidden()
    await expect(page.locator('.topbar')).toBeHidden()
    await expect(report.getByRole('textbox', { name: 'Questions or notes for my doctor' })).toBeHidden()
    await expect(report.locator('.report__notes-print')).toBeVisible()
    await expect(report.locator('.report__notes-print')).toHaveText('Is this related to my blood pressure?')
    await page.emulateMedia({ media: 'screen' })

    await page.goBack()
    await expect(page.getByRole('heading', { name: 'Log a symptom' })).toBeVisible()
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })

  test('nothing overflows sideways and the log stays readable', async ({ page }) => {
    await openPatient(page, uniquePatientId())
    await logSymptom(page, 'A fairly long description of a throbbing headache behind the left eye', 6)

    const widths = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      table: document.querySelector('.log-table')!.getBoundingClientRect().right,
    }))
    expect(widths.page).toBeLessThanOrEqual(widths.viewport)
    expect(widths.table).toBeLessThanOrEqual(widths.viewport)

    await page.getByRole('button', { name: 'Doctor report' }).click()
    const reportWidth = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(reportWidth).toBeLessThanOrEqual(widths.viewport)
  })
})
