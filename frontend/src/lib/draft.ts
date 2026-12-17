/**
 * Unsent form input, kept on the device so a reload, crash or closed tab
 * never loses a half-typed entry. One draft per patient; removed as soon as
 * the entry is safe (saved, or kept in the outbox).
 */
import { isBodyArea } from './bodyAreas'
import type { BodyArea } from '../types'

export interface Draft {
  description: string
  severity: number | null
  bodyArea: BodyArea | null
  backdate: boolean
  /** datetime-local value */
  occurredAt: string
  savedAt: string
}

/** A week-old half-entry about how someone felt is no longer trustworthy. */
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

const key = (patientId: string) => `hurtbeat.draft.${patientId}`

export function isEmptyDraft(d: Pick<Draft, 'description' | 'severity' | 'bodyArea'>): boolean {
  return d.description.trim() === '' && d.severity === null && d.bodyArea === null
}

export function readDraft(patientId: string, now = new Date()): Draft | null {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(key(patientId)) ?? 'null')
    if (typeof raw !== 'object' || raw === null) return null
    const d = raw as Partial<Draft>
    const valid =
      typeof d.description === 'string' &&
      (d.severity === null || (typeof d.severity === 'number' && Number.isInteger(d.severity) && d.severity >= 1 && d.severity <= 10)) &&
      (d.bodyArea === null || isBodyArea(d.bodyArea)) &&
      typeof d.backdate === 'boolean' &&
      typeof d.occurredAt === 'string' &&
      typeof d.savedAt === 'string' &&
      !Number.isNaN(Date.parse(d.savedAt))
    if (!valid) return null
    if (now.getTime() - Date.parse(d.savedAt!) > DRAFT_MAX_AGE_MS) {
      clearDraft(patientId)
      return null
    }
    return d as Draft
  } catch {
    return null
  }
}

/** Best effort: a draft that can't be stored (private mode, full) is simply not kept. */
export function writeDraft(patientId: string, draft: Omit<Draft, 'savedAt'>, now = new Date()): void {
  try {
    if (isEmptyDraft(draft)) window.localStorage.removeItem(key(patientId))
    else window.localStorage.setItem(key(patientId), JSON.stringify({ ...draft, savedAt: now.toISOString() }))
  } catch {
    /* ignore */
  }
}

export function clearDraft(patientId: string): void {
  try {
    window.localStorage.removeItem(key(patientId))
  } catch {
    /* ignore */
  }
}
