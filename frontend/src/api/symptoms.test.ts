import { describe, expect, it } from 'vitest'

import { makeInsights, makeLog } from '../test/fixtures'
import type { Insights, SymptomLog } from '../types'
import { normalizeInsights, normalizeLog } from './symptoms'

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
