import { useId, useState, type MouseEvent, type PointerEvent } from 'react'

import { BODY_AREA_LABEL, BODY_AREAS } from '../lib/bodyAreas'
import { BACK, FRONT, nearestArea, VIEW_H, VIEW_W, type Shape } from '../lib/bodyGeometry'
import type { BodyArea } from '../types'

/** Where a pointer event lands, in the figure's viewBox units. */
function pointInFigure(event: MouseEvent<SVGSVGElement> | PointerEvent<SVGSVGElement>): { x: number; y: number } | null {
  const bounds = event.currentTarget.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return null
  return {
    x: ((event.clientX - bounds.left) / bounds.width) * VIEW_W,
    y: ((event.clientY - bounds.top) / bounds.height) * VIEW_H,
  }
}

interface FigureProps {
  caption: string
  shapes: Shape[]
  sides: [string, string]
  regionClass: (area: BodyArea) => string
  regionStyle?: (area: BodyArea) => React.CSSProperties | undefined
  onPick?: (area: BodyArea) => void
}

function Figure({ caption, shapes, sides, regionClass, regionStyle, onPick }: FigureProps) {
  const [hovered, setHovered] = useState<BodyArea | null>(null)

  // The whole figure is the tap target: a direct hit picks that part, and a
  // tap in a gap or just beside a thin part picks the nearest one.
  const areaAt = (event: MouseEvent<SVGSVGElement> | PointerEvent<SVGSVGElement>): BodyArea | null => {
    const hit = (event.target as Element).closest?.('[data-area]')?.getAttribute('data-area') as BodyArea | null
    if (hit) return hit
    const point = pointInFigure(event)
    return point ? nearestArea(shapes, point.x, point.y) : null
  }
  const interactive = onPick
    ? {
        onClick: (event: MouseEvent<SVGSVGElement>) => {
          const area = areaAt(event)
          if (area) onPick(area)
        },
        onPointerMove: (event: PointerEvent<SVGSVGElement>) => setHovered(areaAt(event)),
        onPointerLeave: () => setHovered(null),
      }
    : {}

  return (
    <figure className="body-figure">
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        focusable="false"
        className={onPick ? `is-interactive${hovered ? ' is-aiming' : ''}` : undefined}
        {...interactive}
      >
        {shapes.map((shape) => (
          <path
            key={shape.area}
            d={shape.d}
            data-area={shape.area}
            className={`${regionClass(shape.area)}${onPick && hovered === shape.area ? ' is-hovered' : ''}`}
            style={regionStyle?.(shape.area)}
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
  /** `via` says how it was chosen: a tap on the figure or chip, or the keyboard. */
  onChange: (area: BodyArea | null, via: 'tap' | 'keyboard') => void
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

  const pick = (area: BodyArea) => onChange(area === value ? null : area, 'tap')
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
            onChange={() => onChange(null, 'keyboard')}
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
              onChange={() => onChange(area, 'keyboard')}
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
                <button type="button" className="link-button" onClick={() => onChange(null, 'tap')} tabIndex={-1} aria-hidden="true">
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
