import { describe, expect, it, vi } from 'vitest'

import { makeInsights, makeLog, makeSummary } from '../test/fixtures'
import type { Insights, SummaryResponse, SymptomLog } from '../types'
import { normalizeInsights, normalizeLog, normalizeSummary, SUMMARY_TIMEOUT_MS, symptomsApi } from './symptoms'

describe('response normalisers (new frontend, older backend)', () => {
  it('defaults a missing body area to null', () => {
    const { body_area: _omitted, ...fromOldApi } = makeLog()

    expect(normalizeLog(fromOldApi as SymptomLog).body_area).toBeNull()
  })

  it('fills arrays an older insights API does not send', () => {
    const { body_areas: _a, alerts: _b, ...fromOldApi } = makeInsights({
      severe_episodes: [{ ...makeLog(), body_area: undefined } as unknown as SymptomLog],
    })

    const result = normalizeInsights(fromOldApi as Insights)

    expect(result.body_areas).toEqual([])
    expect(result.alerts).toEqual([])
    expect(result.severe_episodes[0]?.body_area).toBeNull()
  })

  it('leaves complete responses untouched', () => {
    const complete = makeInsights({ body_areas: [{ area: 'head', count: 2, average_severity: 5 }] })

    expect(normalizeInsights(complete)).toEqual(complete)
  })
})

describe('summary request', () => {
  it('is a POST with the timezone and a longer timeout, normalised', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ...makeSummary(), notice: undefined, alerts: undefined }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    try {
      const result = await symptomsApi.summary('patient 1', { timeZone: 'Asia/Kolkata' })

      const [url, init] = fetchMock.mock.calls[0]!
      expect(url).toBe('/api/patients/patient%201/summary?tz=Asia%2FKolkata')
      expect(init?.method).toBe('POST')
      expect(result.notice).toBeNull()
      expect(result.alerts).toEqual([])
      expect(SUMMARY_TIMEOUT_MS).toBeGreaterThan(30_000)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('fills missing summary lists from an unexpected reply', () => {
    const partial = { ...makeSummary(), summary: { overview: 'Only an overview' } } as unknown as SummaryResponse

    expect(normalizeSummary(partial).summary).toEqual({
      overview: 'Only an overview',
      patterns: [],
      notable_episodes: [],
      questions_for_doctor: [],
    })
  })
})
