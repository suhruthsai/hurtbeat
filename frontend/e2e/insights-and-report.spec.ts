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

test('the doctor summary falls back to rules when no AI key is set', async ({ page }) => {
  await openPatient(page, uniquePatientId())
  await logSymptom(page, 'Throbbing headache behind the eyes', 8)
  await page.getByRole('button', { name: 'Doctor report' }).click()

  await page.getByRole('button', { name: 'Write summary' }).click()

  const card = page.getByRole('region', { name: 'Summary for my doctor' })
  await expect(card.getByText('Rule-based summary')).toBeVisible()
  await expect(card.getByText(/AI summaries aren’t set up|AI summaries aren't set up/)).toBeVisible()
  await expect(card.getByText(/^1 entry on 1 of the last 30 days/)).toBeVisible()

  await card.getByRole('button', { name: 'Add these questions to my notes' }).click()
  await expect(page.getByRole('textbox', { name: 'Questions or notes for my doctor' })).toHaveValue(
    /What should I do when my severity reaches 7 or more\?/,
  )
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

test.describe('chart sizing', () => {
  test.use({ viewport: { width: 320, height: 700 } })

  test('the chart fits the smallest phones and follows window resizes', async ({ page }) => {
    await openPatient(page, uniquePatientId())
    await logSymptom(page, 'Headache', 5)
    await page.getByRole('button', { name: 'Doctor report' }).click()

    const chartWidths = () =>
      page.evaluate(() => {
        const box = document.querySelector('.report .trend-chart__box')!.getBoundingClientRect().width
        const svg = document.querySelector('.report svg.recharts-surface')!.getBoundingClientRect().width
        return { box: Math.floor(box), svg: Math.floor(svg), page: document.documentElement.scrollWidth }
      })

    await expect(page.locator('.report svg.recharts-surface')).toBeVisible()
    const narrow = await chartWidths()
    expect(narrow.page).toBeLessThanOrEqual(320)
    expect(narrow.svg).toBeLessThanOrEqual(narrow.box)

    await page.setViewportSize({ width: 900, height: 700 })
    await expect.poll(async () => (await chartWidths()).svg).toBeGreaterThan(narrow.svg + 200)
    const wide = await chartWidths()
    expect(Math.abs(wide.svg - wide.box)).toBeLessThanOrEqual(1)
  })
})

