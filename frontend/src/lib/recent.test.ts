import { describe, expect, it } from 'vitest'

import { makeLog } from '../test/fixtures'
import { recentDescriptions } from './recent'

describe('recentDescriptions', () => {
  it('returns distinct descriptions, newest first, limited', () => {
    const logs = [
      makeLog({ id: 1, description: 'Headache', timestamp: '2026-12-01T08:00:00Z' }),
      makeLog({ id: 2, description: 'Nausea', timestamp: '2026-12-02T08:00:00Z' }),
      makeLog({ id: 3, description: '  headache ', timestamp: '2026-12-03T08:00:00Z' }),
      makeLog({ id: 4, description: 'Dizziness', timestamp: '2026-12-04T08:00:00Z' }),
      makeLog({ id: 5, description: 'Cough', timestamp: '2026-12-05T08:00:00Z' }),
    ]

    expect(recentDescriptions(logs, 3)).toEqual(['Cough', 'Dizziness', 'headache'])
  })

  it('treats differently spaced wording as the same symptom', () => {
    const logs = [
      makeLog({ id: 1, description: 'Sore   throat', timestamp: '2026-12-01T08:00:00Z' }),
      makeLog({ id: 2, description: 'sore throat', timestamp: '2026-12-02T08:00:00Z' }),
    ]

    expect(recentDescriptions(logs)).toEqual(['sore throat'])
  })

  it('is empty for a new patient', () => {
    expect(recentDescriptions([])).toEqual([])
  })
})
