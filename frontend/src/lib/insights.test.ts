import { describe, expect, it } from 'vitest'

import { makeInsights } from '../test/fixtures'
import { describeInsights } from './insights'

const withData = { total_entries: 12, days_logged: 9 }
const titles = (overrides: Parameters<typeof makeInsights>[0]) =>
  describeInsights(makeInsights({ ...withData, ...overrides })).map((s) => s.title)

describe('describeInsights', () => {
  it('says nothing when there is no data', () => {
    expect(describeInsights(makeInsights())).toEqual([])
  })

  it.each([
    ['improving', -31.9, 'Severity is down 32%', 'positive'],
    ['worsening', 40, 'Severity is up 40%', 'negative'],
    ['stable', 4, 'Severity is broadly stable', 'neutral'],
  ] as const)('describes a %s direction', (status, change, title, tone) => {
    const [first] = describeInsights(
      makeInsights({ ...withData, direction: { status, recent_average: 4.7, previous_average: 6.9, change_percent: change } }),
    )

    expect(first).toMatchObject({ id: 'direction', title, tone })
    expect(first?.detail).toBe('Average 4.7 over the last 14 days, compared with 6.9 in the 14 days before.')
  })

  it('explains when there is not enough data to compare', () => {
    expect(titles({})).toContain('Not enough data to compare yet')
  })

  it('names the most frequent symptom and lists the others', () => {
    const statement = describeInsights(
      makeInsights({
        ...withData,
        top_symptoms: [
          { symptom: 'Headache', count: 11, average_severity: 5.8 },
          { symptom: 'Dizziness', count: 4, average_severity: 6.2 },
        ],
      }),
    ).find((s) => s.id === 'top-symptom')

    expect(statement?.title).toBe('Headache is the most frequent symptom')
    expect(statement?.detail).toBe('Mentioned in 11 entries, average severity 5.8. Also frequent: dizziness (4).')
  })

  it('uses the singular for a single entry', () => {
    const statement = describeInsights(
      makeInsights({ ...withData, top_symptoms: [{ symptom: 'Cough', count: 1, average_severity: 3 }] }),
    ).find((s) => s.id === 'top-symptom')

    expect(statement?.detail).toBe('Mentioned in 1 entry, average severity 3.0.')
  })

  it('reports a time-of-day pattern', () => {
    const statement = describeInsights(
      makeInsights({
        ...withData,
        time_of_day: { period: 'evening', average_severity: 8, entry_count: 3, overall_average: 5.5 },
      }),
    ).find((s) => s.id === 'time-of-day')

    expect(statement).toMatchObject({ title: 'Symptoms are worse in the evening', tone: 'negative' })
    expect(statement?.detail).toBe('Average 8.0 in the evening versus 5.5 overall (3 entries).')
  })

  it('counts severe entries, or reassures when there are none', () => {
    expect(titles({ severe_count: 1 })).toContain('1 severe entry in 30 days')
    expect(titles({ severe_count: 7 })).toContain('7 severe entries in 30 days')
    expect(titles({ severe_count: 0 })).toContain('No severe entries in 30 days')
  })

  it('encourages more regular logging when adherence is low', () => {
    const low = describeInsights(makeInsights({ total_entries: 3, days_logged: 3 })).find((s) => s.id === 'adherence')
    const good = describeInsights(makeInsights({ total_entries: 20, days_logged: 20 })).find((s) => s.id === 'adherence')

    expect(low?.title).toBe('Logged on 3 of the last 30 days')
    expect(low?.detail).toMatch(/more regularly/)
    expect(good?.detail).not.toMatch(/more regularly/)
  })

  it('names the most affected body area', () => {
    const statement = describeInsights(
      makeInsights({
        ...withData,
        body_areas: [
          { area: 'head', count: 11, average_severity: 5.8 },
          { area: 'neck', count: 3, average_severity: 4 },
        ],
      }),
    ).find((s) => s.id === 'body-area')

    expect(statement?.title).toBe('Head is the most affected area')
    expect(statement?.detail).toBe('11 entries located there, average severity 5.8. Also: neck (3).')
  })

  it('phrases whole-body symptoms naturally', () => {
    expect(titles({ body_areas: [{ area: 'general', count: 4, average_severity: 5 }] })).toContain(
      'Most symptoms are not in one place',
    )
  })
})
