import { describe, expect, it } from 'vitest'

import { areaPrefix, isOnlyAreaPrefix, swapAreaPrefix } from './bodyAreas'

describe('body area starter text', () => {
  it('starts the description with the area name', () => {
    expect(areaPrefix('head')).toBe('Head: ')
    expect(areaPrefix('pelvis')).toBe('Pelvis & hips: ')
    expect(areaPrefix('general')).toBe('Whole body: ')
  })

  it('recognises a description that is only a starter', () => {
    expect(isOnlyAreaPrefix('Head: ')).toBe(true)
    expect(isOnlyAreaPrefix('  lower back:  ')).toBe(true)
    expect(isOnlyAreaPrefix('Head: throbbing')).toBe(false)
    expect(isOnlyAreaPrefix('Headache')).toBe(false)
    expect(isOnlyAreaPrefix('')).toBe(false)
  })

  it('swaps only the leading area label, keeping the patient’s words', () => {
    expect(swapAreaPrefix('Head: throbbing pain', 'neck')).toBe('Neck: throbbing pain')
    expect(swapAreaPrefix('  right arm:tingling', 'left_arm')).toBe('Left arm: tingling')
    expect(swapAreaPrefix('Whole body: tired', 'chest')).toBe('Chest: tired')
  })

  it('leaves text that does not start with an area label alone', () => {
    expect(swapAreaPrefix('Throbbing pain in my head', 'neck')).toBeNull()
    expect(swapAreaPrefix('Headache: since morning', 'neck')).toBeNull()
  })
})
