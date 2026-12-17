import { expect, type Locator, type Page } from '@playwright/test'

/** Every test works on its own patient, so tests are independent and can run in parallel. */
export function uniquePatientId(): string {
  return `e2e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export async function openPatient(page: Page, patientId: string): Promise<void> {
  await page.goto('/')
  const input = page.getByLabel('Patient ID')
  await input.fill(patientId)
  await page.getByRole('button', { name: 'Open' }).click()
  await expect(input).toHaveValue(patientId)
  // The entry count only renders once this patient's log has loaded.
  await expect(page.getByText(/\d+ entr(y|ies) · oldest first/)).toBeVisible()
}

export function descriptionField(page: Page): Locator {
  return page.getByLabel(/what are you experiencing/i)
}

export async function fillSymptom(page: Page, description: string, severity: number): Promise<void> {
  await descriptionField(page).fill(description)
  await page.getByRole('radio', { name: new RegExp(`^${severity} —`) }).check()
}

export async function logSymptom(page: Page, description: string, severity: number): Promise<void> {
  await fillSymptom(page, description, severity)
  await page.getByRole('button', { name: 'Save entry' }).click()
  await expect(page.getByRole('status').filter({ hasText: `Logged “${description}”` })).toBeVisible()
}

/** Symptom descriptions in table order (top to bottom). */
export function tableDescriptions(page: Page): Locator {
  return page.locator('.log-table tbody td.log-table__desc')
}

/** Pick a body area the way a mouse/touch user does: by tapping the figure. */
export async function tapBodyArea(page: Page, area: string): Promise<void> {
  await page
    .locator('.body-map path', { has: page.locator('title', { hasText: new RegExp(`^${area}$`) }) })
    .first()
    .click()
  await expect(page.locator('.body-map__status strong')).toHaveText(area)
}
