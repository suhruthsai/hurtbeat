import { describe, expect, it } from 'vitest'

import { BACK, FRONT, nearestArea, TAP_REACH } from './bodyGeometry'

describe('nearestArea', () => {
  it('returns the part under the point', () => {
    expect(nearestArea(FRONT, 50, 18)).toBe('head')
    expect(nearestArea(FRONT, 50, 55)).toBe('chest')
    expect(nearestArea(BACK, 50, 55)).toBe('upper_back')
  })

  it('picks the nearest part for taps in gaps and beside thin parts', () => {
    expect(nearestArea(FRONT, 15, 70)).toBe('right_arm') // outside the arm on the viewer's left
    expect(nearestArea(FRONT, 85, 70)).toBe('left_arm')
    expect(nearestArea(FRONT, 58, 34)).toBe('neck') // just beside the 10-unit-wide neck
    expect(nearestArea(FRONT, 41, 222)).toBe('right_leg') // just below a foot
  })

  it('mirrors left and right between the front and back views', () => {
    expect(nearestArea(FRONT, 20, 70)).toBe('right_arm')
    expect(nearestArea(BACK, 20, 70)).toBe('left_arm')
  })

  it('ignores taps too far from every part', () => {
    expect(nearestArea(FRONT, 2, 2)).toBeNull()
    expect(nearestArea(FRONT, 18 - TAP_REACH - 1, 70)).toBeNull()
    expect(nearestArea(FRONT, 18 - TAP_REACH, 70)).toBe('right_arm')
  })

  it('every part on both views can be reached at its centre', () => {
    for (const shapes of [FRONT, BACK]) {
      for (const { area, box } of shapes) {
        expect(nearestArea(shapes, box.x + box.w / 2, box.y + box.h / 2)).toBe(area)
      }
    }
  })
})
