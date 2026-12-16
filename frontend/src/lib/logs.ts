import type { SymptomLog } from '../types'

const byTimeThenId = (a: SymptomLog, b: SymptomLog) =>
  Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.id - b.id

/**
 * Insert a newly created log into an already-sorted (oldest first) list.
 * A back-dated entry lands in its chronological place rather than at the end.
 */
export function insertChronologically(logs: readonly SymptomLog[], log: SymptomLog): SymptomLog[] {
  return [...logs.filter((existing) => existing.id !== log.id), log].sort(byTimeThenId)
}
