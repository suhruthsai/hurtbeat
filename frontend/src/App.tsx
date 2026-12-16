import { lazy, Suspense, useEffect, useState } from 'react'

import { Alert } from './components/Alert'
import { PatientSwitcher } from './components/PatientSwitcher'
import { SymptomForm } from './components/SymptomForm'
import { SymptomTable } from './components/SymptomTable'
import { TrendSummary } from './components/TrendSummary'
import { TREND_DAYS, usePatientData } from './hooks/usePatientData'
import { DEFAULT_PATIENT_ID, isValidPatientId } from './lib/patient'
import type { NewSymptom } from './types'

// Recharts is the largest dependency; load it only once there is a chart to draw.
const SeverityTrendChart = lazy(() => import('./components/SeverityTrendChart'))

const STORAGE_KEY = 'hurtbeat.patientId'

function initialPatientId(): string {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return stored && isValidPatientId(stored) ? stored : DEFAULT_PATIENT_ID
  } catch {
    return DEFAULT_PATIENT_ID
  }
}

export default function App() {
  const [patientId, setPatientId] = useState(initialPatientId)
  const [lastSavedId, setLastSavedId] = useState<number>()
  const { logs, trend, addSymptom, reload } = usePatientData(patientId)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, patientId)
    } catch {
      /* storage unavailable (private mode): the app still works without it */
    }
  }, [patientId])

  function changePatient(next: string) {
    setPatientId(next)
    setLastSavedId(undefined)
  }

  async function handleSubmit(entry: NewSymptom) {
    const created = await addSymptom(entry)
    setLastSavedId(created.id)
    return created
  }

  const retry = (
    <button type="button" className="button button--secondary button--small" onClick={reload}>
      Try again
    </button>
  )

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar__inner">
          <a className="brand" href="/" aria-label="Hurtbeat home">
            <svg className="brand__mark" viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="6" />
              <path d="M6 19h5l3-8 4 12 3-7h5" />
            </svg>
            <span className="brand__name">Hurtbeat</span>
            <span className="brand__tagline">track the rhythm of how you feel</span>
          </a>
          <PatientSwitcher key={patientId} patientId={patientId} onChange={changePatient} />
        </div>
      </header>

      <main className="layout">
        <section className="panel panel--form" aria-labelledby="log-heading">
          <h2 id="log-heading" className="panel__title">
            Log a symptom
          </h2>
          <p className="panel__subtitle">
            Record symptoms as they happen. Your care team sees the same log and trend.
          </p>
          <SymptomForm key={patientId} patientId={patientId} onSubmit={handleSubmit} />
        </section>

        <div className="layout__main">
          <section className="panel" aria-labelledby="trend-heading">
            <div className="panel__header">
              <h2 id="trend-heading" className="panel__title">
                Severity trend
              </h2>
              <span className="panel__meta">Daily average · last {TREND_DAYS} days</span>
            </div>
            {trend.status === 'loading' && <div className="skeleton skeleton--chart" aria-label="Loading trend" />}
            {trend.status === 'error' && (
              <Alert tone="error" title="Couldn’t load the trend" action={trend.error.retryable ? retry : undefined}>
                {trend.error.message}
              </Alert>
            )}
            {trend.status === 'success' && (
              <>
                <TrendSummary trend={trend.data} />
                {trend.data.total_entries === 0 ? (
                  <div className="empty-state empty-state--chart">
                    <p className="empty-state__title">Nothing to chart yet</p>
                    <p className="empty-state__text">
                      Once you log symptoms, their daily average severity for the last {TREND_DAYS} days appears here.
                    </p>
                  </div>
                ) : (
                  <Suspense fallback={<div className="skeleton skeleton--chart" aria-label="Loading chart" />}>
                    <SeverityTrendChart points={trend.data.points} />
                  </Suspense>
                )}
              </>
            )}
          </section>

          <section className="panel" aria-labelledby="history-heading">
            <div className="panel__header">
              <h2 id="history-heading" className="panel__title">
                Symptom log
              </h2>
              {logs.status === 'success' && (
                <span className="panel__meta">
                  {logs.data.length} {logs.data.length === 1 ? 'entry' : 'entries'} · oldest first
                </span>
              )}
            </div>
            {logs.status === 'loading' && <div className="skeleton skeleton--table" aria-label="Loading symptom log" />}
            {logs.status === 'error' && (
              <Alert tone="error" title="Couldn’t load your symptom log" action={logs.error.retryable ? retry : undefined}>
                {logs.error.message}
              </Alert>
            )}
            {logs.status === 'success' && <SymptomTable logs={logs.data} highlightId={lastSavedId} />}
          </section>
        </div>
      </main>

      <footer className="footer">
        <p>
          Hurtbeat records what you report; it does not diagnose. If you have chest pain, difficulty breathing,
          sudden weakness or another emergency, call your local emergency number.
        </p>
      </footer>
    </div>
  )
}
