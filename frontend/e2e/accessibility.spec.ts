/**
 * Automated WCAG 2.1 AA checks with axe-core on every screen and state a
 * patient can reach. Automated scans catch roughly a third of issues; they
 * complement, not replace, keyboard and screen-reader testing.
 */
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { fillSymptom, logSymptom, openPatient, uniquePatientId } from './helpers'

async function expectNoViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
  expect(summary).toEqual([])
}

test.describe('accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await openPatient(page, uniquePatientId())
  })

  test('empty dashboard', async ({ page }) => {
    await expectNoViolations(page)
  })

  test('dashboard with data, insights and an alert', async ({ page }) => {
    await logSymptom(page, 'Chest pain when climbing stairs', 8)
    await logSymptom(page, 'Headache', 5)
    await logSymptom(page, 'Mild ache', 2) // every severity badge colour gets checked
    await expect(page.getByRole('figure')).toBeVisible()
    await expectNoViolations(page)
  })

  test('form validation and submission error states', async ({ page }) => {
    await page.getByRole('button', { name: 'Save entry' }).click()
    await expect(page.getByText('Choose a severity from 1 to 10.')).toBeVisible()
    await expectNoViolations(page)

    await page.route('**/api/symptoms', (route) => route.abort('internetdisconnected'))
    await fillSymptom(page, 'Cough', 3)
    await page.getByRole('button', { name: 'Save entry' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expectNoViolations(page)
  })

  test('doctor report', async ({ page }) => {
    await logSymptom(page, 'Dizziness when standing', 9)
    await page.getByRole('button', { name: 'Doctor report' }).click()
    await expect(page.getByRole('figure')).toBeVisible()
    await expectNoViolations(page)
  })
})

test.describe('accessibility on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })

  test('dashboard', async ({ page }) => {
    await openPatient(page, uniquePatientId())
    await logSymptom(page, 'Nausea', 5)
    await expectNoViolations(page)
  })
})

test.describe('accessibility in low-light mode', () => {
  test.use({ colorScheme: 'dark' })

  test('dashboard with data and alerts', async ({ page }) => {
    await openPatient(page, uniquePatientId())
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await logSymptom(page, 'Chest pain when climbing stairs', 8)
    await logSymptom(page, 'Mild headache', 2)
    await expect(page.getByRole('figure')).toBeVisible()
    await expectNoViolations(page)
  })

  test('doctor report', async ({ page }) => {
    await openPatient(page, uniquePatientId())
    await logSymptom(page, 'Dizziness when standing', 9)
    await page.getByRole('button', { name: 'Doctor report' }).click()
    await expect(page.getByRole('figure')).toBeVisible()
    await expectNoViolations(page)
  })

  test('the theme is applied before first paint (no white flash)', async ({ page }) => {
    // Inspect the document before any app script has run.
    await page.route('**/src/main.tsx', (route) => route.abort())
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  })
})
