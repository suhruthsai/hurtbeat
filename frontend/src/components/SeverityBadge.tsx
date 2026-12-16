import { BAND_LABEL, severityBand } from '../lib/severity'

export function SeverityBadge({ score }: { score: number }) {
  const band = severityBand(score)
  return (
    <span className={`severity-badge severity-badge--${band}`} title={`${BAND_LABEL[band]} (${score}/10)`}>
      <span className="severity-badge__score">{score}</span>
      <span className="severity-badge__label">{BAND_LABEL[band]}</span>
    </span>
  )
}
