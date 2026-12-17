import { useEffect, useState } from 'react'

import { ApiError } from './api/client'

import { Alert } from './components/Alert'
import { DoctorReport } from './components/DoctorReport'
import { ErrorBoundary } from './components/ErrorBoundary'
import { InsightAlerts } from './components/InsightAlerts'
import { InsightList } from './components/InsightList'
import { LazyTrendChart } from './components/LazyTrendChart'
import { OutboxBanner } from './components/OutboxBanner'
import { PatientSwitcher } from './components/PatientSwitcher'
import { RhythmStrip } from './components/RhythmStrip'
import { SymptomForm, type SubmitOutcome, type TimedEntry } from './components/SymptomForm'
import { SymptomTable } from './components/SymptomTable'
import { ThemeToggle } from './components/ThemeToggle'
import { TrendSummary } from './components/TrendSummary'
import { useHashView } from './hooks/useHashView'
import { useOnlineStatus } from './hooks/useOnlineStatus'
import { useOutbox } from './hooks/useOutbox'
import { ThemeContext, useTheme } from './hooks/useTheme'
import { TREND_DAYS, usePatientData } from './hooks/usePatientData'
import { formatLongDay, localDateKey } from './lib/format'
import { recentSymptoms } from './lib/recent'
import { DEFAULT_PATIENT_ID, isValidPatientId } from './lib/patient'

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
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [view, navigate] = useHashView()
  const { theme, toggle: toggleTheme } = useTheme()
  const { logs, trend, insights, addSymptom, acceptSaved, reload } = usePatientData(patientId)
  const outbox = useOutbox(patientId, acceptSaved)
  const online = useOnlineStatus()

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
    setSelectedDay(null)
  }

  async function handleSubmit(entry: TimedEntry, idempotencyKey: string): Promise<SubmitOutcome> {
    try {
      const created = await addSymptom(entry, idempotencyKey)
      setLastSavedId(created.id)
      setSelectedDay(null) // show the full log so the new entry is visible
      return { status: 'saved', log: created }
    } catch (error) {
      // Unreachable or failing server: keep the entry on the device and send it
      // later with the same key, so it can never be saved twice.
      if (error instanceof ApiError && error.retryable) {
        try {
          outbox.add(idempotencyKey, entry)
          setSelectedDay(null)
          return { status: 'queued', error }
        } catch {
          // Storage unavailable (e.g. private mode, full): fall back to the form's error + retry.
        }
      }
      throw error
    }
  }

  const retry = (
    <button type="button" className="button button--secondary button--small" onClick={reload}>
      Try again
    </button>
  )

  return (
    <ThemeContext.Provider value={theme}>
      <div className="app">
        <header className="topbar no-print">
          <div className="topbar__inner">
            <a className="brand" href="#/">
              <svg className="brand__mark" viewBox="0 0 32 32" aria-hidden="true">
                <rect width="32" height="32" rx="6" />
                <path d="M6 19h5l3-8 4 12 3-7h5" />
              </svg>
              <span className="brand__name">Hurtbeat</span>
              <span className="brand__tagline">track the rhythm of how you feel</span>
            </a>
            <div className="topbar__actions">
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
              <PatientSwitcher key={patientId} patientId={patientId} onChange={changePatient} />
              {view === 'dashboard' && (
                <button type="button" className="button button--primary button--small" onClick={() => navigate('report')}>
                  Doctor report
                </button>
              )}
            </div>
          </div>
        </header>

        {view === 'report' ? (
          <main className="report-page">
            <ErrorBoundary what="the report">
              <DoctorReport
                patientId={patientId}
                logs={logs}
                trend={trend}
                insights={insights}
                onBack={() => navigate('dashboard')}
                onRetry={reload}
              />
            </ErrorBoundary>
          </main>
        ) : (
          <main className="layout">
            <section className="panel panel--form" aria-labelledby="log-heading">
              <h2 id="log-heading" className="panel__title">
                Log a symptom
              </h2>
              <p className="panel__subtitle">
                Record symptoms as they happen. Your care team sees the same log and trend.
              </p>
              <ErrorBoundary what="the entry form">
                <SymptomForm
                  key={patientId}
                  patientId={patientId}
                  onSubmit={handleSubmit}
                  recentSymptoms={logs.status === 'success' ? recentSymptoms(logs.data) : []}
                />
              </ErrorBoundary>
            </section>

            <div className="layout__main">
              <OutboxBanner online={online} items={outbox.items} syncing={outbox.syncing} onSyncNow={() => void outbox.syncNow()} />
              {insights.status === 'success' && <InsightAlerts alerts={insights.data.alerts} />}

              <section className="panel" aria-labelledby="trend-heading">
                <div className="panel__header">
                  <h2 id="trend-heading" className="panel__title">
                    Severity trend
                  </h2>
                  <span className="panel__meta">Daily average · last {TREND_DAYS} days</span>
                </div>
                {trend.status === 'loading' && <div className="skeleton skeleton--chart" role="status" aria-label="Loading trend" />}
                {trend.status === 'error' && (
                  <Alert tone="error" title="Couldn’t load the trend" action={trend.error.retryable ? retry : undefined}>
                    {trend.error.message}
                  </Alert>
                )}
                {trend.status === 'success' && (
                  <ErrorBoundary what="the trend">
                    <TrendSummary trend={trend.data} />
                    {trend.data.total_entries > 0 && (
                      <RhythmStrip points={trend.data.points} selectedDay={selectedDay} onSelectDay={setSelectedDay} />
                    )}
                    {trend.data.total_entries === 0 ? (
                      <div className="empty-state empty-state--chart">
                        <p className="empty-state__title">Nothing to chart yet</p>
                        <p className="empty-state__text">
                          Once you log symptoms, their daily average severity for the last {TREND_DAYS} days appears
                          here.
                        </p>
                      </div>
                    ) : (
                      <LazyTrendChart points={trend.data.points} />
                    )}
                  </ErrorBoundary>
                )}
              </section>

              <section className="panel" aria-labelledby="insights-heading">
                <div className="panel__header">
                  <h2 id="insights-heading" className="panel__title">
                    Insights
                  </h2>
                  <span className="panel__meta">From your entries · not a diagnosis</span>
                </div>
                {insights.status === 'loading' && <div className="skeleton skeleton--insights" role="status" aria-label="Loading insights" />}
                {insights.status === 'error' && (
                  <Alert tone="error" title="Couldn’t load insights" action={insights.error.retryable ? retry : undefined}>
                    {insights.error.message}
                  </Alert>
                )}
                {insights.status === 'success' && (
                  <ErrorBoundary what="your insights">
                    <InsightList insights={insights.data} />
                  </ErrorBoundary>
                )}
              </section>

              <section className="panel" aria-labelledby="history-heading">
                <div className="panel__header">
                  <h2 id="history-heading" className="panel__title">
                    Symptom log
                  </h2>
                  {logs.status === 'success' && (
                    <span className="panel__meta">
                      {logs.data.length} {logs.data.length === 1 ? 'entry' : 'entries'}
                      {outbox.items.length > 0 && ` · ${outbox.items.length} on this device`} · oldest first
                    </span>
                  )}
                </div>
                {logs.status === 'loading' && <div className="skeleton skeleton--table" role="status" aria-label="Loading symptom log" />}
                {logs.status === 'error' && (
                  <Alert tone="error" title="Couldn’t load your symptom log" action={logs.error.retryable ? retry : undefined}>
                    {logs.error.message}
                  </Alert>
                )}
                {logs.status === 'success' && selectedDay && (
                  <div className="filter-chip" role="status">
                    <span>
                      Showing <strong>{formatLongDay(selectedDay)}</strong> only
                    </span>
                    <button type="button" className="button button--secondary button--small" onClick={() => setSelectedDay(null)}>
                      Show all entries
                    </button>
                  </div>
                )}
                {logs.status === 'success' && (
                  <ErrorBoundary what="your symptom log">
                    <SymptomTable
                      logs={selectedDay ? logs.data.filter((log) => localDateKey(log.timestamp) === selectedDay) : logs.data}
                      highlightId={lastSavedId}
                      pending={
                        selectedDay
                          ? outbox.items.filter((item) => localDateKey(item.entry.timestamp) === selectedDay)
                          : outbox.items
                      }
                      onRetry={outbox.retry}
                      onDiscard={outbox.discard}
                    />
                  </ErrorBoundary>
                )}
              </section>
            </div>
          </main>
        )}

        <footer className="footer no-print">
          <p>
            Hurtbeat records what you report; it does not diagnose. If you have chest pain, difficulty breathing, sudden
            weakness or another emergency, call your local emergency number.
          </p>
        </footer>
      </div>
    </ThemeContext.Provider>
  )
}
