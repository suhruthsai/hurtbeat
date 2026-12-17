import type { BodyArea, SymptomLog } from '../types'

export interface RecentSymptom {
  description: string
  bodyArea: BodyArea | null
}

/**
 * The patient's most recent distinct symptoms, newest first, with where they
 * were last felt. Duplicates are detected case- and whitespace-insensitively;
 * the most recent wording and location are kept.
 */
export function recentSymptoms(logs: readonly SymptomLog[], limit = 4): RecentSymptom[] {
  const seen = new Set<string>()
  const result: RecentSymptom[] = []
  const newestFirst = [...logs].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp) || b.id - a.id)
  for (const log of newestFirst) {
    const key = log.description.trim().replace(/\s+/g, ' ').toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ description: log.description.trim(), bodyArea: log.body_area })
    if (result.length === limit) break
  }
  return result
}
