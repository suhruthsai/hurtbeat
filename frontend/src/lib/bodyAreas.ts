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
