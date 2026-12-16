import { expect, test } from '@playwright/test'

import { descriptionField, fillSymptom, logSymptom, openPatient, tableDescriptions, uniquePatientId } from './helpers'

test.describe('symptom tracking', () => {
  test.beforeEach(async ({ page }) => {
    await openPatient(page, uniquePatientId())
  })

  test('a new patient sees helpful empty states', async ({ page }) => {
    await expect(page.getByText('No symptoms logged yet')).toBeVisible()
    await expect(page.getByText('Nothing to chart yet')).toBeVisible()
  })

  test('logged symptoms appear in the table oldest first, newest at the bottom', async ({ page }) => {
    const entries = ['Morning headache', 'Nausea after breakfast', 'Light sensitivity', 'Neck stiffness', 'Evening fatigue']
    for (const [i, description] of entries.entries()) {
      await logSymptom(page, description, i + 3)
    }

    await expect(tableDescriptions(page)).toHaveText(entries)
    await expect(page.getByText('5 entries · oldest first')).toBeVisible()
    await expect(page.locator('.log-table tbody tr').last()).toHaveClass(/is-new/)
  })

  test('the 30-day trend reflects the logged severities', async ({ page }) => {
    await logSymptom(page, 'Throbbing headache', 4)
    await logSymptom(page, 'Throbbing headache, worse', 8)

    const average = page.locator('.stats__item').filter({ hasText: '30-day average' })
    await expect(average).toContainText('6.0')
    await expect(page.locator('.stats__item').filter({ hasText: 'Days logged' })).toContainText('1/30')
    await expect(page.getByRole('figure')).toHaveAccessibleName(/30 days, 1 days with entries/)
    await expect(page.locator('.recharts-line-dot, .recharts-dot').first()).toBeVisible()
  })

  test('a back-dated entry is placed in chronological order', async ({ page }) => {
    await logSymptom(page, 'Logged just now', 5)

    // Yesterday, in the browser's (Asia/Kolkata) local time, as a datetime-local value.
    const yesterday = await page.evaluate(() => {
      const d = new Date(Date.now() - 24 * 60 * 60 * 1000)
      const pad = (n: number) => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
    })
    await fillSymptom(page, 'Happened yesterday', 2)
    await page.getByRole('button', { name: 'Earlier' }).click()
    await page.getByLabel('Date and time the symptom occurred').fill(yesterday)
    await page.getByRole('button', { name: 'Save entry' }).click()

    await expect(tableDescriptions(page)).toHaveText(['Happened yesterday', 'Logged just now'])
  })

  test('entries are persisted on the server and survive a reload', async ({ page }) => {
    await logSymptom(page, 'Persistent cough', 3)

    await page.reload()

    await expect(tableDescriptions(page)).toHaveText(['Persistent cough'])
  })

  test('invalid input is caught before anything is sent', async ({ page }) => {
    const posts: string[] = []
    page.on('request', (request) => {
      if (request.method() === 'POST') posts.push(request.url())
    })

    await descriptionField(page).fill('    ')
    await page.getByRole('button', { name: 'Save entry' }).click()

    await expect(page.getByText('Describe the symptom you are experiencing.')).toBeVisible()
    await expect(page.getByText('Choose a severity from 1 to 10.')).toBeVisible()
    expect(posts).toEqual([])
  })
})

test.describe('submission failures', () => {
  test.beforeEach(async ({ page }) => {
    await openPatient(page, uniquePatientId())
  })

  test('a network failure is reported, input is kept, and retry succeeds', async ({ page }) => {
    await page.route('**/api/symptoms', (route) => route.abort('internetdisconnected'))

    await fillSymptom(page, 'Dizziness when standing', 6)
    await page.getByRole('button', { name: 'Save entry' }).click()

    const alert = page.getByRole('alert')
    await expect(alert).toContainText('Couldn’t save your entry')
    await expect(alert).toContainText('couldn\'t reach Hurtbeat')
    await expect(descriptionField(page)).toHaveValue('Dizziness when standing')
    await expect(page.getByRole('radio', { name: /^6 —/ })).toBeChecked()
    await expect(page.getByText('No symptoms logged yet')).toBeVisible()

    await page.unroute('**/api/symptoms')
    await alert.getByRole('button', { name: 'Try again' }).click()

    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(tableDescriptions(page)).toHaveText(['Dizziness when standing'])
  })

  test('a server error is reported with a retry option and nothing is added', async ({ page }) => {
    await page.route('**/api/symptoms', (route) =>
      route.fulfill({ status: 500, contentType: 'text/html', body: '<h1>Internal Server Error</h1>' }),
    )

    await fillSymptom(page, 'Chest tightness', 7)
    await page.getByRole('button', { name: 'Save entry' }).click()

    const alert = page.getByRole('alert')
    await expect(alert).toContainText('The server ran into a problem and nothing was saved.')
    await expect(alert.getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(page.getByText('No symptoms logged yet')).toBeVisible()
  })

  test('a slow server does not allow double submission', async ({ page }) => {
    let posts = 0
    await page.route('**/api/symptoms', async (route) => {
      posts += 1
      await new Promise((resolve) => setTimeout(resolve, 800))
      await route.continue()
    })

    await fillSymptom(page, 'Sore throat', 3)
    const save = page.getByRole('button', { name: 'Save entry' })
    await save.click()
    await expect(page.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    await page.getByRole('button', { name: 'Saving…' }).click({ force: true })

    await expect(tableDescriptions(page)).toHaveText(['Sore throat'])
    expect(posts).toBe(1)
  })
})
