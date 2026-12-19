/**
 * Body map geometry (viewBox 0 0 100 228) and the hit test that turns a tap
 * anywhere on a figure into the nearest body part.
 */
import type { BodyArea } from '../types'

export const VIEW_W = 100
export const VIEW_H = 228

interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface Shape {
  area: BodyArea
  d: string
  box: Box
}

type Outline = Omit<Shape, 'area'>

const rect = (x: number, y: number, w: number, h: number, r: number): Outline => ({
  d: `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - 2 * r}a${r},${r} 0 0 1 -${r},-${r}v-${h - 2 * r}a${r},${r} 0 0 1 ${r},-${r}z`,
  box: { x, y, w, h },
})
const circle = (cx: number, cy: number, r: number): Outline => ({
  d: `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 -${2 * r},0`,
  box: { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r },
})

const HEAD = circle(50, 18, 12)
const NECK = rect(45, 31, 10, 7, 2)
const ARM_VIEWER_LEFT = rect(18, 40, 11, 66, 5)
const ARM_VIEWER_RIGHT = rect(71, 40, 11, 66, 5)
const LEG_VIEWER_LEFT = rect(34, 118, 14, 96, 6)
const LEG_VIEWER_RIGHT = rect(52, 118, 14, 96, 6)
const PELVIS = rect(33, 97, 34, 19, 6)

// Front view faces the viewer, so the patient's right is on the viewer's left.
export const FRONT: Shape[] = [
  { area: 'head', ...HEAD },
  { area: 'neck', ...NECK },
  { area: 'chest', ...rect(31, 39, 38, 31, 8) },
  { area: 'abdomen', ...rect(33, 71, 34, 25, 3) },
  { area: 'pelvis', ...PELVIS },
  { area: 'right_arm', ...ARM_VIEWER_LEFT },
  { area: 'left_arm', ...ARM_VIEWER_RIGHT },
  { area: 'right_leg', ...LEG_VIEWER_LEFT },
  { area: 'left_leg', ...LEG_VIEWER_RIGHT },
]

// Back view: the patient's left is on the viewer's left.
export const BACK: Shape[] = [
  { area: 'head', ...HEAD },
  { area: 'neck', ...NECK },
  { area: 'upper_back', ...rect(31, 39, 38, 36, 8) },
  { area: 'lower_back', ...rect(33, 76, 34, 20, 3) },
  { area: 'pelvis', ...PELVIS },
  { area: 'left_arm', ...ARM_VIEWER_LEFT },
  { area: 'right_arm', ...ARM_VIEWER_RIGHT },
  { area: 'left_leg', ...LEG_VIEWER_LEFT },
  { area: 'right_leg', ...LEG_VIEWER_RIGHT },
]

/** How far (in viewBox units) a tap may land from a part and still pick it. */
export const TAP_REACH = 14

/**
 * The body part nearest to a point on the figure, or null if the point is
 * further than `reach` from every part. Several parts are only a few pixels
 * wide (the neck, arms and legs), so picking the nearest one means a tap in
 * the gap beside an arm, or on the edge of the neck, still counts.
 */
export function nearestArea(shapes: Shape[], x: number, y: number, reach = TAP_REACH): BodyArea | null {
  let best: { area: BodyArea; distance: number } | null = null
  for (const { area, box } of shapes) {
    const dx = Math.max(box.x - x, 0, x - (box.x + box.w))
    const dy = Math.max(box.y - y, 0, y - (box.y + box.h))
    const distance = Math.hypot(dx, dy)
    if (distance <= reach && (!best || distance < best.distance)) best = { area, distance }
  }
  return best?.area ?? null
}
