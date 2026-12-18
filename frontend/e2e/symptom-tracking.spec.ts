import { expect, test } from '@playwright/test'

import { descriptionField, fillSymptom, logSymptom, openPatient, tableDescriptions, uniquePatientId } from './helpers'
import { API_URL } from './ports'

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

  test('offline: the entry waits on the device, then syncs when the connection returns', async ({ page, context }) => {
    await context.setOffline(true)
    await fillSymptom(page, 'Dizziness when standing', 6)
    await page.getByRole('button', { name: 'Save entry' }).click()

    // Requirement 5: an error message, and nothing lost.
    await expect(page.getByRole('alert')).toContainText('Couldn’t reach Hurtbeat: saved on this device')
    await expect(page.getByRole('status').filter({ hasText: 'You’re offline' })).toContainText('1 entry saved on this device')
    const row = page.locator('.log-table tbody tr').last()
    await expect(row).toContainText('Dizziness when standing')
    await expect(row).toContainText('Waiting to send')

    await context.setOffline(false)

    await expect(page.getByText('Waiting to send', { exact: true })).toHaveCount(0)
    await page.reload()
    await expect(tableDescriptions(page)).toHaveText(['Dizziness when standing'])
  })

  test('a lost response is never saved twice (idempotency key)', async ({ page }) => {
    // The server stores the entry, but the browser never receives the reply.
    let lostOnce = false
    await page.route('**/api/symptoms', async (route) => {
      if (!lostOnce && route.request().method() === 'POST') {
        lostOnce = true
        await route.fetch() // reaches the real server, which saves it
        await route.abort('connectionreset')
        return
      }
      await route.continue()
    })

    await fillSymptom(page, 'Throbbing headache', 7)
    await page.getByRole('button', { name: 'Save entry' }).click()
    await expect(page.getByRole('alert')).toContainText('saved on this device')

    await page.getByRole('button', { name: 'Send now' }).click()
    await expect(page.getByText('Waiting to send', { exact: true })).toHaveCount(0)

    await page.reload()
    await expect(tableDescriptions(page)).toHaveText(['Throbbing headache']) // exactly one
  })

  test('a server error keeps the entry on the device until the server recovers', async ({ page }) => {
    await page.route('**/api/symptoms', (route) =>
      route.fulfill({ status: 500, contentType: 'text/html', body: '<h1>Internal Server Error</h1>' }),
    )

    await fillSymptom(page, 'Chest tightness', 7)
    await page.getByRole('button', { name: 'Save entry' }).click()

    await expect(page.getByRole('alert').first()).toContainText('The server had a problem: saved on this device')
    await expect(page.locator('.log-table tbody tr').last()).toContainText('Waiting to send')

    await page.unroute('**/api/symptoms')
    await page.getByRole('button', { name: 'Send now' }).click()

    await expect(page.getByText('Waiting to send', { exact: true })).toHaveCount(0)
    await expect(tableDescriptions(page)).toHaveText(['Chest tightness'])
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

test('a half-typed entry survives a page reload', async ({ page }) => {
  await openPatient(page, uniquePatientId())
  await fillSymptom(page, 'Burning sensation in my left foot', 5)

  await page.reload()

  await expect(descriptionField(page)).toHaveValue('Burning sensation in my left foot')
  await expect(page.getByRole('radio', { name: /^5 —/ })).toBeChecked()
  await expect(page.getByRole('status').filter({ hasText: 'Draft restored' })).toBeVisible()

  await page.getByRole('button', { name: 'Save entry' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Logged' })).toBeVisible()
  await page.reload()
  await expect(descriptionField(page)).toHaveValue('') // no stale draft after saving
})

test.describe('on a short laptop screen', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  test('Save entry stays reachable when the log is long', async ({ page, request }) => {
    // A long history makes the page much taller than the pinned form panel's
    // column, which is when a sticky panel taller than the window hides its
    // own Save button.
    const patientId = uniquePatientId()
    for (let day = 1; day <= 24; day++) {
      const response = await request.post(`${API_URL}/api/symptoms`, {
        data: {
          patient_id: patientId,
          description: `Headache day ${day}`,
          severity: (day % 10) + 1,
          timestamp: new Date(Date.now() - day * 86_400_000).toISOString(),
        },
      })
      expect(response.status()).toBe(201)
    }
    await openPatient(page, patientId)

    // Read down the log first, so the form panel is pinned to the top. A pinned
    // panel must fit the window, or its Save button is out of reach.
    await page.evaluate(() => window.scrollTo(0, 700))
    const panel = await page.locator('.panel--form').boundingBox()
    expect(panel!.y + panel!.height).toBeLessThanOrEqual(720)

    const save = page.getByRole('button', { name: 'Save entry' })
    await save.scrollIntoViewIfNeeded()
    await expect(save).toBeInViewport()
  })
})
