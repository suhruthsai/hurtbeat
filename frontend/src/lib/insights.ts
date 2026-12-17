/**
 * Turns the structured insights from the API into short, plain-language
 * statements. Wording lives here (not in the API) so it is easy to test,
 * adjust or translate, and the API stays presentation-free.
 */
import type { Insights, TimeOfDay } from '../types'
import { BODY_AREA_LABEL } from './bodyAreas'

export type InsightTone = 'positive' | 'negative' | 'neutral'

export interface InsightStatement {
  id: string
  tone: InsightTone
  title: string
  detail: string
}

const PERIOD_LABEL: Record<TimeOfDay, string> = {
  morning: 'morning',
  afternoon: 'afternoon',
  evening: 'evening',
  night: 'night',
}

const one = (n: number) => n.toFixed(1)
const entries = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`

export function describeInsights(insights: Insights): InsightStatement[] {
  if (insights.total_entries === 0) return []
  const statements: InsightStatement[] = []
  const { direction } = insights

  if (direction.status === 'insufficient_data' || direction.change_percent === null) {
    statements.push({
      id: 'direction',
      tone: 'neutral',
      title: 'Not enough data to compare yet',
      detail: 'Log at least 3 entries in each of the last two fortnights to see whether things are improving.',
    })
  } else {
    const change = Math.abs(Math.round(direction.change_percent))
    const detail = `Average ${one(direction.recent_average ?? 0)} over the last 14 days, compared with ${one(
      direction.previous_average ?? 0,
    )} in the 14 days before.`
    if (direction.status === 'improving') {
      statements.push({ id: 'direction', tone: 'positive', title: `Severity is down ${change}%`, detail })
    } else if (direction.status === 'worsening') {
      statements.push({ id: 'direction', tone: 'negative', title: `Severity is up ${change}%`, detail })
    } else {
      statements.push({ id: 'direction', tone: 'neutral', title: 'Severity is broadly stable', detail })
    }
  }

  const [top, ...others] = insights.top_symptoms
  if (top) {
    const also = others.length ? ` Also frequent: ${others.map((s) => `${s.symptom.toLowerCase()} (${s.count})`).join(', ')}.` : ''
    statements.push({
      id: 'top-symptom',
      tone: 'neutral',
      title: `${top.symptom} is the most frequent symptom`,
      detail: `Mentioned in ${entries(top.count)}, average severity ${one(top.average_severity)}.${also}`,
    })
  }

  const [topArea, ...otherAreas] = insights.body_areas
  if (topArea) {
    const also = otherAreas.length
      ? ` Also: ${otherAreas.map((a) => `${BODY_AREA_LABEL[a.area].toLowerCase()} (${a.count})`).join(', ')}.`
      : ''
    statements.push({
      id: 'body-area',
      tone: 'neutral',
      title:
        topArea.area === 'general'
          ? 'Most symptoms are not in one place'
          : `${BODY_AREA_LABEL[topArea.area]} is the most affected area`,
      detail: `${entries(topArea.count)} located there, average severity ${one(topArea.average_severity)}.${also}`,
    })
  }

  if (insights.time_of_day) {
    const t = insights.time_of_day
    statements.push({
      id: 'time-of-day',
      tone: 'negative',
      title: `Symptoms are worse in the ${PERIOD_LABEL[t.period]}`,
      detail: `Average ${one(t.average_severity)} in the ${PERIOD_LABEL[t.period]} versus ${one(t.overall_average)} overall (${entries(t.entry_count)}).`,
    })
  }

  statements.push(
    insights.severe_count > 0
      ? {
          id: 'severe',
          tone: 'negative',
          title: `${insights.severe_count} severe ${insights.severe_count === 1 ? 'entry' : 'entries'} in ${insights.days} days`,
          detail: 'Scores of 7 or higher in this period.',
        }
      : {
          id: 'severe',
          tone: 'positive',
          title: `No severe entries in ${insights.days} days`,
          detail: 'Nothing scored 7 or higher in this period.',
        },
  )

  const adherence = insights.days_logged / insights.days
  statements.push({
    id: 'adherence',
    tone: 'neutral',
    title: `Logged on ${insights.days_logged} of the last ${insights.days} days`,
    detail:
      adherence < 0.5
        ? 'Logging more regularly makes these insights more reliable.'
        : 'Regular logging like this makes the trend more reliable.',
  })

  return statements
}
