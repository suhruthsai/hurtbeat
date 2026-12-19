import { useId, useState } from 'react'

import type { Resource } from '../hooks/usePatientData'
import { formatDate, formatDateTime, formatDayWithYear, formatTime, localDateKey } from '../lib/format'
import type { Insights, SeverityTrend, SummaryResponse, SymptomLog } from '../types'
import { Alert } from './Alert'
import { BODY_AREA_LABEL } from '../lib/bodyAreas'
import { BodyHeatMap } from './BodyMap'
import { DoctorSummaryCard } from './DoctorSummaryCard'
import { InsightAlerts } from './InsightAlerts'
import { InsightList } from './InsightList'
import { LazyTrendChart } from './LazyTrendChart'
import { RhythmStrip } from './RhythmStrip'
import { SeverityBadge } from './SeverityBadge'
import { TrendSummary } from './TrendSummary'

interface DoctorReportProps {
  patientId: string
  logs: Resource<SymptomLog[]>
  trend: Resource<SeverityTrend>
  insights: Resource<Insights>
  onBack: () => void
  onRetry: () => void
  /** Injectable for tests; defaults to the browser's print dialog. */
  print?: () => void
  /** Injectable for tests; defaults to the summary API. */
  loadSummary?: (patientId: string) => Promise<SummaryResponse>
}

/**
 * One-page summary a patient can print or save as PDF for an appointment.
 * Ordered the way a clinician reads: alerts, overview, observations, worst
 * episodes, then the full log as an appendix.
 */
export function DoctorReport({
  patientId,
  logs,
  trend,
  insights,
  onBack,
  onRetry,
  print = () => window.print(),
  loadSummary,
}: DoctorReportProps) {
  const notesId = useId()
  const [notes, setNotes] = useState('')
  const [preparedAt] = useState(() => new Date())

  const toolbar = (
    <div className="report__toolbar no-print">
      <button type="button" className="button button--secondary button--small" onClick={onBack}>
        ← Back to dashboard
      </button>
      <span className="report__tip">Tip: choose “Save as PDF” in the print dialog to email it.</span>
      <button
        type="button"
        className="button button--primary button--small"
        onClick={print}
        disabled={logs.status !== 'success' || trend.status !== 'success' || insights.status !== 'success'}
      >
        Print / Save as PDF
      </button>
    </div>
  )

  const failed = [logs, trend, insights].find((r) => r.status === 'error')
  if (failed?.status === 'error') {
    return (
      <article className="report">
        {toolbar}
        <Alert
          tone="error"
          title="Couldn’t prepare the report"
          action={
            failed.error.retryable ? (
              <button type="button" className="button button--secondary button--small" onClick={onRetry}>
                Try again
              </button>
            ) : undefined
          }
        >
          {failed.error.message}
        </Alert>
      </article>
    )
  }

  if (logs.status !== 'success' || trend.status !== 'success' || insights.status !== 'success') {
    return (
      <article className="report" aria-busy="true">
        {toolbar}
        <div className="skeleton skeleton--table" role="status" aria-label="Preparing report" />
      </article>
    )
  }

  const summary = insights.data
  const periodLogs = logs.data.filter((log) => localDateKey(log.timestamp) >= summary.start_date)

  return (
    <article className="report" aria-labelledby="report-title">
      {toolbar}

      <header className="report__header">
        <div>
          <p className="report__eyebrow">Hurtbeat · patient-reported symptom summary</p>
          <h1 id="report-title" className="report__title">
            Symptom summary for my appointment
          </h1>
        </div>
        <dl className="report__meta">
          <div>
            <dt>Patient ID</dt>
            <dd>{patientId}</dd>
          </div>
          <div>
            <dt>Period</dt>
            <dd>
              {formatDayWithYear(summary.start_date)} – {formatDayWithYear(summary.end_date)}
            </dd>
          </div>
          <div>
            <dt>Prepared</dt>
            <dd>{formatDateTime(preparedAt)}</dd>
          </div>
          <div>
            <dt>Timezone</dt>
            <dd>{summary.timezone}</dd>
          </div>
        </dl>
      </header>

      <InsightAlerts alerts={summary.alerts} />

      {summary.total_entries === 0 ? (
        <div className="empty-state">
          <p className="empty-state__title">Nothing logged in the last {summary.days} days</p>
          <p className="empty-state__text">Log symptoms on the dashboard and they will appear in this report.</p>
        </div>
      ) : (
        <>
          <DoctorSummaryCard
            patientId={patientId}
            load={loadSummary}
            onUseQuestions={(questions) =>
              setNotes((current) => [current.trim(), ...questions].filter(Boolean).join('\n'))
            }
          />

          <section className="report__section" aria-labelledby="report-overview">
            <h2 id="report-overview">Severity over the last {summary.days} days</h2>
            <TrendSummary trend={trend.data} />
            <RhythmStrip points={trend.data.points} />
            <LazyTrendChart points={trend.data.points} />
          </section>

          <section className="report__section" aria-labelledby="report-observations">
            <h2 id="report-observations">Key observations</h2>
            <InsightList insights={summary} />
          </section>

          {summary.body_areas.length > 0 && (
            <section className="report__section" aria-labelledby="report-body">
              <h2 id="report-body">Where symptoms are felt</h2>
              <div className="report__body">
                <BodyHeatMap counts={summary.body_areas} />
                <div className="table-wrap">
                  <table className="report-table">
                    <thead>
                      <tr>
                        <th scope="col">Area</th>
                        <th scope="col" className="num">Entries</th>
                        <th scope="col" className="num">Avg severity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.body_areas.map((a) => (
                        <tr key={a.area}>
                          <td>{BODY_AREA_LABEL[a.area]}</td>
                          <td className="num">{a.count}</td>
                          <td className="num">{a.average_severity.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <p className="report__muted">Darker = more entries. Left/right are the patient’s own sides.</p>
            </section>
          )}

          <div className="report__columns">
            <section className="report__section" aria-labelledby="report-frequent">
              <h2 id="report-frequent">Most frequent symptoms</h2>
              {summary.top_symptoms.length ? (
                <div className="table-wrap">
                  <table className="report-table">
                    <thead>
                      <tr>
                        <th scope="col">Symptom</th>
                        <th scope="col" className="num">Entries</th>
                        <th scope="col" className="num">Avg severity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.top_symptoms.map((s) => (
                        <tr key={s.symptom}>
                          <td>{s.symptom}</td>
                          <td className="num">{s.count}</td>
                          <td className="num">{s.average_severity.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="report__muted">No common symptom terms recognised in the descriptions.</p>
              )}
            </section>

            <section className="report__section" aria-labelledby="report-severe">
              <h2 id="report-severe">Most severe episodes</h2>
              {summary.severe_episodes.length ? (
                <div className="table-wrap">
                  <table className="report-table">
                    <thead>
                      <tr>
                        <th scope="col">When</th>
                        <th scope="col">Symptom</th>
                        <th scope="col" className="num">Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.severe_episodes.map((log) => (
                        <tr key={log.id}>
                          <td className="nowrap">
                            {formatDate(log.timestamp)}, {formatTime(log.timestamp)}
                          </td>
                          <td>
                            {log.description}
                            {log.body_area && <span className="log-table__area">{BODY_AREA_LABEL[log.body_area]}</span>}
                          </td>
                          <td className="num">
                            <SeverityBadge score={log.severity} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="report__muted">No entries scored 7 or higher in this period.</p>
              )}
            </section>
          </div>
        </>
      )}

      <section className="report__section" aria-labelledby="report-notes">
        <h2 id="report-notes">
          <label htmlFor={notesId}>Questions or notes for my doctor</label>
        </h2>
        <textarea
          id={notesId}
          className="report__notes no-print"
          rows={4}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Is the new medication causing the dizziness? Should I change when I take it?"
        />
        <p className="report__notes-print print-only">{notes.trim() || ' '}</p>
      </section>

      {periodLogs.length > 0 && (
        <section className="report__section report__section--appendix" aria-labelledby="report-log">
          <h2 id="report-log">Full symptom log ({periodLogs.length} entries, oldest first)</h2>
          <div className="table-wrap">
            <table className="report-table report-table--log">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Time</th>
                  <th scope="col">Symptom</th>
                  <th scope="col">Area</th>
                  <th scope="col" className="num">Severity</th>
                </tr>
              </thead>
              <tbody>
                {periodLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="nowrap">{formatDate(log.timestamp)}</td>
                    <td className="nowrap">{formatTime(log.timestamp)}</td>
                    <td>{log.description}</td>
                    <td>{log.body_area ? BODY_AREA_LABEL[log.body_area] : '—'}</td>
                    <td className="num">{log.severity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <footer className="report__footer">
        Patient-reported data recorded in Hurtbeat. Severity uses a 1–10 scale (1–3 mild, 4–6 moderate, 7–10
        severe). Observations are generated by fixed rules from these entries; the summary, if included, says whether
        AI or fixed rules wrote it. Both describe what was logged and are not a diagnosis.
      </footer>
    </article>
  )
}
