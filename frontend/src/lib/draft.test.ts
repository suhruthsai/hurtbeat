import { describe, expect, it } from 'vitest'

import { DRAFT_MAX_AGE_MS, clearDraft, readDraft, writeDraft } from './draft'

const draft = {
  description: 'Sharp pain behind left eye',
  severity: 7,
  bodyArea: 'head' as const,
  backdate: false,
  occurredAt: '2026-12-16T09:30',
}
const NOW = new Date('2026-12-16T10:00:00Z')

describe('draft storage', () => {
  it('round-trips a draft per patient', () => {
    writeDraft('p1', draft, NOW)

    expect(readDraft('p1', NOW)).toEqual({ ...draft, savedAt: NOW.toISOString() })
    expect(readDraft('p2', NOW)).toBeNull()
  })

  it('does not keep an empty draft', () => {
    writeDraft('p1', draft, NOW)
    writeDraft('p1', { ...draft, description: '   ', severity: null, bodyArea: null }, NOW)

    expect(window.localStorage.getItem('hurtbeat.draft.p1')).toBeNull()
  })

  it('drops drafts older than a week', () => {
    writeDraft('p1', draft, NOW)

    expect(readDraft('p1', new Date(NOW.getTime() + DRAFT_MAX_AGE_MS + 1))).toBeNull()
    expect(window.localStorage.getItem('hurtbeat.draft.p1')).toBeNull()
  })

  it.each([
    ['not JSON', '{oops'],
    ['wrong shape', JSON.stringify({ description: 3 })],
    ['severity out of range', JSON.stringify({ ...draft, severity: 11, savedAt: NOW.toISOString() })],
    ['unknown body area', JSON.stringify({ ...draft, bodyArea: 'tail', savedAt: NOW.toISOString() })],
  ])('ignores a corrupt draft (%s)', (_, value) => {
    window.localStorage.setItem('hurtbeat.draft.p1', value)

    expect(readDraft('p1', NOW)).toBeNull()
  })

  it('clears explicitly', () => {
    writeDraft('p1', draft, NOW)
    clearDraft('p1')

    expect(readDraft('p1', NOW)).toBeNull()
  })
})
