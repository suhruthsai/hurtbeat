import type { SymptomLog } from '../types'

/**
 * The patient's most recent distinct symptom descriptions, newest first.
 * Duplicates are detected case- and whitespace-insensitively; the most
 * recent wording is kept.
 */
export function recentDescriptions(logs: readonly SymptomLog[], limit = 4): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  const newestFirst = [...logs].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp) || b.id - a.id)
  for (const log of newestFirst) {
    const key = log.description.trim().replace(/\s+/g, ' ').toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(log.description.trim())
    if (result.length === limit) break
  }
  return result
}
