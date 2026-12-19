import { describe, expect, it } from 'vitest'

import { hasErrors, validateSymptomForm, type SymptomFormValues } from './validation'

const NOW = new Date('2026-12-16T12:00:00Z')
const valid: SymptomFormValues = { description: 'Cough', severity: 3, occurredAt: null }

describe('validateSymptomForm', () => {
  it('accepts a complete entry', () => {
    expect(hasErrors(validateSymptomForm(valid, NOW))).toBe(false)
  })

  it.each(['', '   ', '\n\t'])('rejects a blank description (%j)', (description) => {
    expect(validateSymptomForm({ ...valid, description }, NOW).description).toBeDefined()
  })

  it('rejects descriptions over 500 characters', () => {
    expect(validateSymptomForm({ ...valid, description: 'x'.repeat(501) }, NOW).description).toMatch(/500/)
  })

  it.each([null, 0, 11, 4.5])('rejects severity %s', (severity) => {
    expect(validateSymptomForm({ ...valid, severity }, NOW).severity).toBeDefined()
  })

  it.each([1, 10])('accepts boundary severity %s', (severity) => {
    expect(validateSymptomForm({ ...valid, severity }, NOW).severity).toBeUndefined()
  })

  it('rejects an invalid or future time but allows the past', () => {
    expect(validateSymptomForm({ ...valid, occurredAt: new Date('nope') }, NOW).timestamp).toBeDefined()
    expect(validateSymptomForm({ ...valid, occurredAt: new Date('2026-12-17T12:00:00Z') }, NOW).timestamp).toBeDefined()
    expect(validateSymptomForm({ ...valid, occurredAt: new Date('2026-12-01T12:00:00Z') }, NOW).timestamp).toBeUndefined()
  })

  it('treats a bare body-area starter as not described yet', () => {
    const errors = validateSymptomForm({ ...valid, description: 'Head: ' }, NOW)

    expect(errors.description).toBe('Describe what you feel, e.g. “Head: throbbing pain”.')
    expect(validateSymptomForm({ ...valid, description: 'Head: throbbing' }, NOW).description).toBeUndefined()
  })
})
