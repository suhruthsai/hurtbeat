/** Mirrors BODY_AREAS in backend/app/models.py. Left/right are the patient's own sides. */
import type { BodyArea } from '../types'

export const BODY_AREAS: readonly BodyArea[] = [
  'head',
  'neck',
  'chest',
  'abdomen',
  'pelvis',
  'upper_back',
  'lower_back',
  'left_arm',
  'right_arm',
  'left_leg',
  'right_leg',
  'general',
]

export const BODY_AREA_LABEL: Record<BodyArea, string> = {
  head: 'Head',
  neck: 'Neck',
  chest: 'Chest',
  abdomen: 'Abdomen',
  pelvis: 'Pelvis & hips',
  upper_back: 'Upper back',
  lower_back: 'Lower back',
  left_arm: 'Left arm',
  right_arm: 'Right arm',
  left_leg: 'Left leg',
  right_leg: 'Right leg',
  general: 'Whole body / not one place',
}

export function isBodyArea(value: unknown): value is BodyArea {
  return typeof value === 'string' && (BODY_AREAS as readonly string[]).includes(value)
}

/** Starter text for the description when a body part is tapped: "Head: ". */
export function areaPrefix(area: BodyArea): string {
  return `${area === 'general' ? 'Whole body' : BODY_AREA_LABEL[area]}: `
}

const PREFIXES = new Set(BODY_AREAS.map((area) => areaPrefix(area).trim().toLowerCase()))

/** True when the description is nothing but a starter like "Head:", i.e. not written yet. */
export function isOnlyAreaPrefix(description: string): boolean {
  return PREFIXES.has(description.trim().toLowerCase())
}

/**
 * "Head: throbbing pain" -> "Neck: throbbing pain" when the patient switches
 * area after typing, so the text never contradicts the saved location.
 * Returns null when the text doesn't start with an area label.
 */
export function swapAreaPrefix(description: string, area: BodyArea): string | null {
  const text = description.trimStart()
  const lower = text.toLowerCase()
  for (const prefix of PREFIXES) {
    if (lower.startsWith(prefix)) return areaPrefix(area) + text.slice(prefix.length).trimStart()
  }
  return null
}
