import { useId, useState } from 'react'

import { BODY_AREA_LABEL, BODY_AREAS } from '../lib/bodyAreas'
import type { BodyArea } from '../types'

/* ---------- Figure geometry (viewBox 0 0 100 228) ---------- */

const rect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - 2 * r}a${r},${r} 0 0 1 -${r},-${r}v-${h - 2 * r}a${r},${r} 0 0 1 ${r},-${r}z`
const circle = (cx: number, cy: number, r: number) => `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 -${2 * r},0`

interface Shape {
  area: BodyArea
  d: string
}

const HEAD = circle(50, 18, 12)
const NECK = rect(45, 31, 10, 7, 2)
const ARM_VIEWER_LEFT = rect(18, 40, 11, 66, 5)
const ARM_VIEWER_RIGHT = rect(71, 40, 11, 66, 5)
const LEG_VIEWER_LEFT = rect(34, 118, 14, 96, 6)
const LEG_VIEWER_RIGHT = rect(52, 118, 14, 96, 6)
const PELVIS = rect(33, 97, 34, 19, 6)

// Front view faces the viewer, so the patient's right is on the viewer's left.
const FRONT: Shape[] = [
  { area: 'head', d: HEAD },
  { area: 'neck', d: NECK },
  { area: 'chest', d: rect(31, 39, 38, 31, 8) },
  { area: 'abdomen', d: rect(33, 71, 34, 25, 3) },
  { area: 'pelvis', d: PELVIS },
  { area: 'right_arm', d: ARM_VIEWER_LEFT },
  { area: 'left_arm', d: ARM_VIEWER_RIGHT },
  { area: 'right_leg', d: LEG_VIEWER_LEFT },
  { area: 'left_leg', d: LEG_VIEWER_RIGHT },
]

// Back view: the patient's left is on the viewer's left.
const BACK: Shape[] = [
  { area: 'head', d: HEAD },
  { area: 'neck', d: NECK },
  { area: 'upper_back', d: rect(31, 39, 38, 36, 8) },
  { area: 'lower_back', d: rect(33, 76, 34, 20, 3) },
  { area: 'pelvis', d: PELVIS },
  { area: 'left_arm', d: ARM_VIEWER_LEFT },
  { area: 'right_arm', d: ARM_VIEWER_RIGHT },
  { area: 'left_leg', d: LEG_VIEWER_LEFT },
  { area: 'right_leg', d: LEG_VIEWER_RIGHT },
]

interface FigureProps {
  caption: string
  shapes: Shape[]
  sides: [string, string]
  regionClass: (area: BodyArea) => string
  regionStyle?: (area: BodyArea) => React.CSSProperties | undefined
  onPick?: (area: BodyArea) => void
}

function Figure({ caption, shapes, sides, regionClass, regionStyle, onPick }: FigureProps) {
  return (
    <figure className="body-figure">
      <svg viewBox="0 0 100 228" focusable="false">
        {shapes.map((shape) => (
          <path
            key={shape.area}
            d={shape.d}
            className={regionClass(shape.area)}
            style={regionStyle?.(shape.area)}
            onClick={onPick ? () => onPick(shape.area) : undefined}
          >
            <title>{BODY_AREA_LABEL[shape.area]}</title>
          </path>
        ))}
        <text x="7" y="52" className="body-figure__side">
          {sides[0]}
        </text>
        <text x="93" y="52" className="body-figure__side" textAnchor="end">
          {sides[1]}
        </text>
      </svg>
      <figcaption>{caption}</figcaption>
    </figure>
  )
}

/* ---------- Interactive picker (symptom form) ---------- */

interface BodyMapProps {
  value: BodyArea | null
  onChange: (area: BodyArea | null) => void
  error?: string
  disabled?: boolean
}

/**
 * Optional "where is it?" picker. The figures are the pointer/touch control;
 * a visually hidden native radio group is the keyboard and screen-reader
 * control (arrow keys move between areas), so both stay in sync for free.
 */
export function BodyMap({ value, onChange, error, disabled }: BodyMapProps) {
  const name = useId()
  const [focused, setFocused] = useState<BodyArea | 'none' | null>(null)

  const pick = (area: BodyArea) => onChange(area === value ? null : area)
  const regionClass = (area: BodyArea) =>
    `body-region${area === value ? ' is-selected' : ''}${area === focused ? ' is-focused' : ''}`

  return (
    <fieldset className={`field body-map${error ? ' field--invalid' : ''}`} disabled={disabled}>
      <legend className="field__label">
        Where is it? <span className="field__required">optional</span>
      </legend>

      <div className={`body-map__figures${focused ? ' has-focus' : ''}`} aria-hidden="true">
        <Figure caption="Front" shapes={FRONT} sides={['R', 'L']} regionClass={regionClass} onPick={disabled ? undefined : pick} />
        <Figure caption="Back" shapes={BACK} sides={['L', 'R']} regionClass={regionClass} onPick={disabled ? undefined : pick} />
      </div>

      <div className="visually-hidden">
        <label>
          <input
            type="radio"
            name={name}
            checked={value === null}
            onChange={() => onChange(null)}
            onFocus={() => setFocused('none')}
            onBlur={() => setFocused(null)}
          />
          Not specified
        </label>
        {BODY_AREAS.map((area) => (
          <label key={area}>
            <input
              type="radio"
              name={name}
              value={area}
              checked={value === area}
              onChange={() => onChange(area)}
              onFocus={() => setFocused(area)}
              onBlur={() => setFocused(null)}
            />
            {BODY_AREA_LABEL[area]}
          </label>
        ))}
      </div>

      <div className="body-map__footer">
        <button
          type="button"
          className={`recent__chip${value === 'general' ? ' is-selected' : ''}`}
          onClick={() => pick('general')}
          tabIndex={-1}
          aria-hidden="true"
        >
          Whole body / not one place
        </button>
        {error ? (
          <p className="field__error">{error}</p>
        ) : (
          <p className="field__hint body-map__status" aria-live="polite">
            {value ? (
              <>
                <strong>{BODY_AREA_LABEL[value]}</strong>
                <button type="button" className="link-button" onClick={() => onChange(null)} tabIndex={-1} aria-hidden="true">
                  Clear
                </button>
              </>
            ) : (
              'Tap where you feel it. R/L are your own right and left.'
            )}
          </p>
        )}
      </div>
    </fieldset>
  )
}

/* ---------- Read-only heat map (doctor report) ---------- */

export function BodyHeatMap({ counts }: { counts: { area: BodyArea; count: number }[] }) {
  const byArea = new Map(counts.map((c) => [c.area, c.count]))
  const max = Math.max(1, ...counts.map((c) => c.count))
  const summary = counts.length
    ? `Where symptoms are felt: ${counts.map((c) => `${BODY_AREA_LABEL[c.area]} ${c.count}`).join(', ')}`
    : 'No locations recorded'
  const regionStyle = (area: BodyArea): React.CSSProperties | undefined => {
    const count = byArea.get(area)
    return count ? { fillOpacity: Math.round((0.2 + 0.8 * (count / max)) * 100) / 100 } : undefined
  }
  const regionClass = (area: BodyArea) => `body-region body-region--static${byArea.has(area) ? ' is-hot' : ''}`

  return (
    <div className="body-heatmap" role="img" aria-label={summary}>
      <Figure caption="Front" shapes={FRONT} sides={['R', 'L']} regionClass={regionClass} regionStyle={regionStyle} />
      <Figure caption="Back" shapes={BACK} sides={['L', 'R']} regionClass={regionClass} regionStyle={regionStyle} />
    </div>
  )
}
