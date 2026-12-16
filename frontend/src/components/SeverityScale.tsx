import { BAND_LABEL, SEVERITY_ANCHORS, SEVERITY_MAX, SEVERITY_MIN, severityBand } from '../lib/severity'

interface SeverityScaleProps {
  value: number | null
  onChange: (value: number) => void
  error?: string
  disabled?: boolean
}

const SCORES = Array.from({ length: SEVERITY_MAX - SEVERITY_MIN + 1 }, (_, i) => i + SEVERITY_MIN)

/**
 * 1-10 rating built from native radio inputs, so keyboard (arrow keys) and
 * screen-reader behaviour come from the browser rather than custom code.
 */
export function SeverityScale({ value, onChange, error, disabled }: SeverityScaleProps) {
  return (
    <fieldset
      className={`field severity-scale${error ? ' field--invalid' : ''}`}
      aria-describedby={error ? 'severity-error' : 'severity-hint'}
      disabled={disabled}
    >
      <legend className="field__label">
        Severity <span className="field__required">required</span>
      </legend>
      <div className="severity-scale__options">
        {SCORES.map((score) => (
          <label key={score} className={`severity-scale__option severity-scale__option--${severityBand(score)}`}>
            <input
              type="radio"
              name="severity"
              value={score}
              checked={value === score}
              onChange={() => onChange(score)}
              aria-label={`${score} — ${SEVERITY_ANCHORS[score]}`}
            />
            <span aria-hidden="true">{score}</span>
          </label>
        ))}
      </div>
      <div className="severity-scale__ends" aria-hidden="true">
        <span>Mild</span>
        <span>Moderate</span>
        <span>Severe</span>
      </div>
      {error ? (
        <p className="field__error" id="severity-error">
          {error}
        </p>
      ) : (
        <p className="field__hint" id="severity-hint">
          {value === null ? (
            'How much is this affecting you right now?'
          ) : (
            <>
              <strong>
                {value}/10 · {BAND_LABEL[severityBand(value)]}
              </strong>{' '}
              — {SEVERITY_ANCHORS[value]}
            </>
          )}
        </p>
      )}
    </fieldset>
  )
}
