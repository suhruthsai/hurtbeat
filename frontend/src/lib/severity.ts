/**
 * Severity bands follow the convention of the 0-10 Numeric Rating Scale used
 * in clinical practice: 1-3 mild, 4-6 moderate, 7-10 severe.
 */
export const SEVERITY_MIN = 1
export const SEVERITY_MAX = 10

export type SeverityBand = 'mild' | 'moderate' | 'severe'

export function severityBand(score: number): SeverityBand {
  if (score >= 7) return 'severe'
  if (score >= 4) return 'moderate'
  return 'mild'
}

export const BAND_LABEL: Record<SeverityBand, string> = {
  mild: 'Mild',
  moderate: 'Moderate',
  severe: 'Severe',
}

/** Short anchors shown under the scale so scores mean the same thing every day. */
export const SEVERITY_ANCHORS: Record<number, string> = {
  1: 'Barely noticeable',
  2: 'Mild, easy to ignore',
  3: 'Mild, noticeable',
  4: 'Moderate, distracting',
  5: 'Moderate, hard to ignore',
  6: 'Moderate, limits some activities',
  7: 'Severe, limits most activities',
  8: 'Severe, hard to function',
  9: 'Very severe, unable to function',
  10: 'Worst imaginable',
}
