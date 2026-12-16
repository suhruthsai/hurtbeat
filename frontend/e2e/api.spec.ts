/**
 * The brief's "How it's checked" criteria, run against the live API server.
 */
import { expect, test } from '@playwright/test'

import { uniquePatientId } from './helpers'
import { API_URL } from './ports'

test.use({ baseURL: API_URL })

test('stores five logs with unique timestamps and returns them sorted ascending', async ({ request }) => {
  const patientId = uniquePatientId()
  const timestamps = [
    '2026-12-10T08:00:00Z',
    '2026-12-02T21:15:00Z',
    '2026-12-14T06:30:00Z',
    '2026-12-01T12:00:00Z',
    '2026-12-05T18:45:00Z',
  ]
  for (const [i, timestamp] of timestamps.entries()) {
    const response = await request.post('/api/symptoms', {
      data: { patient_id: patientId, description: `Symptom ${i}`, severity: i + 1, timestamp },
    })
    expect(response.status()).toBe(201)
    expect(await response.json()).toMatchObject({ message: 'Symptom logged successfully.' })
  }

  const listed = await (await request.get(`/api/patients/${patientId}/symptoms`)).json()

  expect(listed.count).toBe(5)
  expect(listed.data.map((log: { timestamp: string }) => log.timestamp)).toEqual([...timestamps].sort())
})

for (const { name, data, field, message } of [
  { name: 'empty description', data: { description: '' }, field: 'description', message: 'Description must not be empty.' },
  { name: 'severity above 10', data: { severity: 11 }, field: 'severity', message: 'Severity must be between 1 and 10.' },
  { name: 'severity below 1', data: { severity: 0 }, field: 'severity', message: 'Severity must be between 1 and 10.' },
]) {
  test(`rejects ${name} with a clear message`, async ({ request }) => {
    const response = await request.post('/api/symptoms', {
      data: { patient_id: uniquePatientId(), description: 'Cough', severity: 4, ...data },
    })

    expect(response.status()).toBe(422)
    const body = await response.json()
    expect(body.error.details).toContainEqual({ field, message })
  })
}

test('returns 30 daily points for the severity trend', async ({ request }) => {
  const patientId = uniquePatientId()
  await request.post('/api/symptoms', { data: { patient_id: patientId, description: 'Headache', severity: 6 } })

  const trend = await (await request.get(`/api/patients/${patientId}/symptoms/trend?days=30&tz=Asia/Kolkata`)).json()

  expect(trend.points).toHaveLength(30)
  expect(trend.total_entries).toBe(1)
  expect(trend.points.at(-1)).toMatchObject({ average_severity: 6, entry_count: 1 })
})
