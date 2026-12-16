import { describe, expect, it } from 'vitest'

import { makeLog } from '../test/fixtures'
import { insertChronologically } from './logs'

describe('insertChronologically', () => {
  const existing = [
    makeLog({ id: 1, timestamp: '2026-12-01T08:00:00Z' }),
    makeLog({ id: 2, timestamp: '2026-12-05T08:00:00Z' }),
  ]

  it('appends a new latest entry at the end', () => {
    const result = insertChronologically(existing, makeLog({ id: 3, timestamp: '2026-12-09T08:00:00Z' }))
    expect(result.map((l) => l.id)).toEqual([1, 2, 3])
  })

  it('places a back-dated entry in chronological position', () => {
    const result = insertChronologically(existing, makeLog({ id: 3, timestamp: '2026-12-03T08:00:00Z' }))
    expect(result.map((l) => l.id)).toEqual([1, 3, 2])
  })

  it('compares instants, not strings with different offsets', () => {
    const result = insertChronologically(existing, makeLog({ id: 3, timestamp: '2026-12-05T10:00:00+05:30' }))
    expect(result.map((l) => l.id)).toEqual([1, 3, 2])
  })

  it('does not duplicate an id that is already present', () => {
    expect(insertChronologically(existing, existing[1]!)).toHaveLength(2)
  })
})
