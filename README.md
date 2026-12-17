# Hurtbeat — Patient Symptom Tracker

[![CI](https://github.com/suhruthsai/hurtbeat/actions/workflows/ci.yml/badge.svg)](https://github.com/suhruthsai/hurtbeat/actions/workflows/ci.yml)

> Built for the **HealthTrack — Patient Symptom Tracker** build-round brief. Hurtbeat is the product name.

A web application where patients log symptoms with a 1–10 severity score and where they feel them,
review them in a chronological table, see their last 30 days as a "rhythm strip" and trend chart with
plain-language insights, and print a one-page report to take to their doctor.

**Stack:** FastAPI · SQLAlchemy 2 · SQLite · Pydantic v2 (backend) — React 19 · TypeScript · Vite · Recharts (frontend)
**Tests:** 143 backend (pytest, ~98% coverage) · 107 frontend unit (Vitest, ~97% lines) · 32 end-to-end (Playwright, including axe-core WCAG 2.1 AA scans in both themes), all run in GitHub Actions CI

---

## Quick start

Prerequisites: **Python 3.12+** and **Node.js 22+**.

### 1. Backend (http://127.0.0.1:8000)

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate      macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
python -m scripts.seed --reset          # optional: ~6 weeks of demo data for patient-001
uvicorn app.main:app --reload --port 8000
```

Interactive API docs: http://127.0.0.1:8000/docs

### 2. Frontend (http://localhost:5173)

```bash
cd frontend
npm install
npm run dev
```

Vite proxies `/api/*` to the backend, so open http://localhost:5173 and you are ready.

### 3. Tests and checks

```bash
# Backend: unit + API tests with coverage (fails below 95%)
cd backend && pytest --cov

# Frontend: lint, types, unit tests with coverage thresholds, production build
cd frontend && npm run lint && npm run typecheck && npm run coverage && npm run build

# End-to-end: real Chromium against a real backend + fresh database
cd frontend && npx playwright install chromium   # first time only
cd frontend && npm run e2e
```

The end-to-end suite starts its **own** backend (port 8001, temporary database) and frontend
(port 5174), so it runs fine while your dev servers are open and never touches your data.

### Configuration (optional)

| Variable | Default | Purpose |
|---|---|---|
| `HURTBEAT_DATABASE_URL` | `sqlite:///./hurtbeat.db` | SQLAlchemy database URL |
| `HURTBEAT_CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Allowed origins if the frontend is served elsewhere |
| `VITE_API_BASE_URL` (frontend) | *(empty → same origin)* | API base URL for a separately hosted backend |

There are no secrets in this project; `.env` files are git-ignored and `backend/.env.example` documents the keys.

---

## Requirements coverage

| # | Requirement | Where | Verified by |
|---|---|---|---|
| 1 | Data model: patient ID, description, severity 1–10, timestamp | [`backend/app/models.py`](backend/app/models.py) | `test_stores_and_retrieves_five_logs_with_unique_timestamps`; e2e `api.spec.ts` |
| 2 | Submit endpoint with validation (non-empty description, severity 1–10) | `POST /api/symptoms` — [`schemas.py`](backend/app/schemas.py), [`domain.py`](backend/app/domain.py), [`api/symptoms.py`](backend/app/api/symptoms.py) | `test_create_symptom.py`; e2e `api.spec.ts` |
| 3 | Retrieve a patient's logs sorted ascending by timestamp | `GET /api/patients/{id}/symptoms` — [`repository.py`](backend/app/repository.py) | `test_list_symptoms.py`; e2e `api.spec.ts` |
| 4 | Front-end form + table, latest entries at the bottom | [`SymptomForm.tsx`](frontend/src/components/SymptomForm.tsx), [`SymptomTable.tsx`](frontend/src/components/SymptomTable.tsx) | `App.test.tsx`, `SymptomTable.test.tsx`; e2e `symptom-tracking.spec.ts` |
| 5 | Front-end error handling for network / server failures | [`api/client.ts`](frontend/src/api/client.ts), `SymptomForm.tsx` | `client.test.ts`, `SymptomForm.test.tsx`; e2e "submission failures" |
| 6 | Line chart of average severity over the last 30 days | `GET /api/patients/{id}/symptoms/trend` — [`trends.py`](backend/app/trends.py), [`SeverityTrendChart.tsx`](frontend/src/components/SeverityTrendChart.tsx) | `test_trends.py`, `chart.test.ts`; e2e trend test |

### Beyond the brief

| Feature | Why it matters | Where |
|---|---|---|
| **Insights** in plain language: direction of travel (last 14 days vs the 14 before), most frequent symptoms, worst time of day, severe entries, logging adherence | The brief promises "insights to healthcare providers". A chart alone leaves the interpretation to the reader | [`backend/app/insights.py`](backend/app/insights.py), [`frontend/src/lib/insights.ts`](frontend/src/lib/insights.ts) |
| **Safety prompts**: red-flag phrases (e.g. chest pain, difficulty breathing) in the last 7 days, or 3+ severe scores in 3 days | A symptom tracker will see emergencies; it should point people to care, never diagnose | `alerts()` in `insights.py` |
| **Doctor report** (`#/report`): one page with the trend, observations, frequent symptoms, worst episodes, the patient's own questions and the full log, with a print stylesheet for paper / PDF | It turns the data into the thing a patient actually brings to an appointment | [`DoctorReport.tsx`](frontend/src/components/DoctorReport.tsx) |
| **Rhythm strip**: the last 30 days as one bar per day, height and colour from that day's severity, a flat dotted baseline for days with nothing logged; tap a day to filter the log | The product's signature view: a month's pattern readable in one glance, including adherence gaps | [`RhythmStrip.tsx`](frontend/src/components/RhythmStrip.tsx) |
| **Body map** (optional): tap where it hurts on front/back figures; locations feed insights ("Head is the most affected area") and a heat map in the report | Location is one of the first things a clinician asks; free text is unreliable for it | [`BodyMap.tsx`](frontend/src/components/BodyMap.tsx), `body_area` in [`models.py`](backend/app/models.py) |
| **Low-light mode**: a dim, warm theme designed for migraine and light sensitivity; follows the OS until chosen, applied before first paint (no white flash) | The people most likely to log symptoms are often the most light-sensitive | [`useTheme.ts`](frontend/src/hooks/useTheme.ts), `styles.css` |
| **Faster logging**: one-tap chips for recent symptoms (restoring their location) and voice dictation where the browser supports it | Recurring symptoms are the norm; typing can hurt | [`recent.ts`](frontend/src/lib/recent.ts), [`useDictation.ts`](frontend/src/hooks/useDictation.ts) |
| **Phone layout**: the log restacks into rows below 640 px; verified by an e2e test at 375 px | Patients log symptoms on their phones | `styles.css`, `e2e/insights-and-report.spec.ts` |
| **Accessibility gate**: axe-core WCAG 2.1 AA scans on every screen and state, in both themes and at phone width | Health tools must work for everyone; the scans already caught contrast and ARIA bugs | [`e2e/accessibility.spec.ts`](frontend/e2e/accessibility.spec.ts) |

---

## Testing strategy

| Layer | Tool | What it proves |
|---|---|---|
| Pure logic | pytest, Vitest | Trend maths, timezone bucketing, validation rules, chronological insert |
| API | pytest + FastAPI `TestClient` | Every endpoint's success and failure contract, against an isolated SQLite file per test with a frozen clock |
| Components | Vitest + Testing Library | The form keeps input on failure, retries, blocks double submits; the table order; accessible labels |
| End-to-end | Playwright (Chromium) | The real browser + real backend + real database together, including simulated network loss and server errors |

**Quality gates:** backend coverage must stay ≥ 95% (branch coverage on), frontend has line/branch
thresholds, `ResourceWarning`s fail the backend suite (this caught unclosed DB connections), and
TypeScript runs in `strict` mode with `noUncheckedIndexedAccess`.

**CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every push and pull request:
backend tests on Python 3.12 and 3.14, frontend lint/types/coverage/build, then the Playwright suite
once both pass. Coverage reports, and the Playwright report on failure, are kept as build artifacts.

---

## Architecture

```
┌────────────────────────── Browser (React + TS) ──────────────────────────┐
│  App ─ PatientSwitcher                                                    │
│   ├─ SymptomForm ── SeverityScale          (input, client validation)     │
│   ├─ TrendSummary + SeverityTrendChart     (lazy-loaded Recharts)         │
│   └─ SymptomTable                          (oldest → newest)              │
│        ▲                                                                  │
│  usePatientData hook  (loading/error state, cancellation, local insert)   │
│        ▲                                                                  │
│  api/symptoms.ts → api/client.ts   (fetch + timeout + typed ApiError)     │
└────────────────────────────────┬──────────────────────────────────────────┘
                                 │ JSON over HTTP  (/api, proxied by Vite in dev)
┌────────────────────────────────▼───────── FastAPI ────────────────────────┐
│  api/symptoms.py   routes: thin — validate, delegate, shape response      │
│  schemas.py        Pydantic contracts + all input validation              │
│  errors.py         one error envelope for 404/409/422/500                 │
│  trends.py         pure functions: 30-day window, daily averages          │
│  repository.py     the only module that writes SQL                        │
│  models.py         SymptomLog + DB constraints   database.py  UTCDateTime │
└────────────────────────────────┬──────────────────────────────────────────┘
                                 ▼
                          SQLite (symptom_logs)
```

### API

| Method | Path | Success | Errors |
|---|---|---|---|
| `POST` | `/api/symptoms` | `201 {"message": "Symptom logged successfully.", "data": {...}}` | `422` invalid input, `409` duplicate timestamp, `500` |
| `GET` | `/api/patients/{patient_id}/symptoms` | `200 {"patient_id", "count", "data": [...]}` (ascending) | `422` invalid ID |
| `GET` | `/api/patients/{patient_id}/symptoms/trend?days=30&tz=Asia/Kolkata` | `200 {"points": [{"date", "average_severity", "entry_count"}], "overall_average", ...}` | `422` bad `days`/`tz` |
| `GET` | `/api/patients/{patient_id}/insights?tz=Asia/Kolkata` | `200 {"direction", "top_symptoms", "time_of_day", "severe_episodes", "alerts", ...}` | `422` bad `tz` |
| `GET` | `/api/health` | `200 {"status": "ok"}` | |

Every error has the same shape, so the UI can place messages next to the right field:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Some of the information provided is not valid.",
    "details": [
      { "field": "description", "message": "Description must not be empty." },
      { "field": "severity", "message": "Severity must be between 1 and 10." }
    ]
  }
}
```

Try it:

```bash
curl -X POST http://127.0.0.1:8000/api/symptoms -H "Content-Type: application/json" \
  -d '{"patient_id": "patient-001", "description": "Dull headache", "severity": 4}'
curl http://127.0.0.1:8000/api/patients/patient-001/symptoms
```

### Data model

| Column | Type | Rules |
|---|---|---|
| `id` | integer PK | |
| `patient_id` | varchar(64) | `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$` |
| `description` | varchar(500) | trimmed, non-blank (`CHECK length(trim(description)) > 0`) |
| `severity` | integer | `CHECK severity BETWEEN 1 AND 10` |
| `timestamp` | datetime (UTC) | when the symptom occurred; defaults to now; `UNIQUE (patient_id, timestamp)` |
| `body_area` | varchar(16), nullable | optional; one of 12 areas (`head`, `neck`, `chest`, …, `general`); left/right are the patient's own sides |
| `created_at` | datetime (UTC) | when the row was written (audit) |

---

## Key decisions and trade-offs

**Validation at the edge, constraints in the database.** Pydantic validates every request and
returns patient-readable messages. The same invariants are repeated as SQL `CHECK` constraints,
so a future script or service that bypasses the API still cannot store severity 11 or a blank
description. The cost is two places to update if a rule changes; the benefit is that bad data
cannot get into a medical record.

**Strict types for severity.** `StrictInt` rejects `5.5`, `"5"` and `true`. A lenient parser would
silently turn `5.9` into `5` or `true` into `1`, and the record would no longer be what the patient entered.

**Timestamps are always timezone-aware UTC.** SQLite drops timezone info, so a custom `UTCDateTime`
column type refuses naive datetimes and always returns aware UTC. All stored values share one
format, so `ORDER BY timestamp` is a correct chronological sort (tested with mixed offsets).
Timestamps more than 5 minutes in the future are rejected; back-dating is allowed, because
patients often log symptoms after the fact. That rule needs "now", so it lives in `domain.py` and
receives the injectable clock instead of calling `datetime.now()` inside a validator, which keeps
it deterministic in tests.

**`UNIQUE (patient_id, timestamp)`.** The brief requires unique timestamps per patient. The
constraint guarantees it, returns a clear `409` instead of a silent duplicate (e.g. a double-tapped
submit), and is also the composite index behind the main query.

**Trend computed on the server, bucketed in the patient's timezone.** "Average severity per day"
depends on where the day boundary falls. A symptom at 23:30 in India is that evening, not the next
UTC day. The client sends its IANA timezone and the server groups by local date. The logic is in
pure functions (`trends.py`) so it can be unit-tested without a database or a clock. Averaging is
done in Python rather than SQL `GROUP BY` because per-timezone date bucketing is awkward and
non-portable in SQLite. 30 days of one patient's data is tiny, so this costs nothing in practice.

**Empty days are `null`, never `0`.** Zero would read as "symptom-free", which the data does not
show. The chart joins logged days and puts a dot only on real measurements. The overall average
is weighted by entry, not a mean of daily means, and values are rounded to one decimal because
self-reported 1–10 scores aren't more precise than that.

**One error envelope + typed client errors.** The backend never leaks internals (500s are logged
and replaced by a generic message). The frontend's `request()` turns every failure into an
`ApiError` with a `kind` (`network`, `timeout`, `server`, `validation`, `conflict`). The UI only
decides *how to show it*: field errors inline, a "Try again" button only for transient failures.

**No data loss on failure.** The form clears only after the server confirms the save. On a network
or server error the patient's text and severity stay in place, and the submit button is disabled
while a request is in flight, so a double click cannot create a duplicate.

**Race-free data loading.** `usePatientData` tags each response with the request key it answers,
and "loading" is derived during render. A slow response for patient A therefore cannot appear while
patient B is selected, and requests are aborted when the patient changes.

**Severity scale follows clinical convention.** The 1–10 input uses the Numeric Rating Scale bands
(mild 1–3, moderate 4–6, severe 7–10) with a short description for each score, so a "6" means the
same thing from one day to the next. It is built from native radio inputs, so keyboard and
screen-reader behaviour come from the browser.

**Insights are rule-based, deliberately not generated by an LLM.** Every statement a patient or
clinician reads must be reproducible, explainable and unable to invent facts. Each rule has an
explicit threshold *and* a minimum amount of data before it says anything (for example, the
direction needs at least 3 entries in each fortnight and a change of at least 10%). Otherwise it
says "not enough data". Symptoms are grouped through a small clinical vocabulary that maps patient
wording ("dizzy", "migraine") to concepts. That's transparent but limited, and the obvious place
where an LLM could later *assist*, behind the same tested interface. The API returns structured
data; the wording lives in the frontend (`lib/insights.ts`) so it can be tested and translated.

**Body map: optional, closed vocabulary, patient's own left/right.** Location is optional so logging
stays fast. The 12 areas are a closed set validated in the API and by a CHECK constraint, so data stays
analysable (free-text locations are not). Front and back figures carry R/L markers because "left" on a
front-facing figure is the viewer's right, a classic source of charting errors. Adding the column
needed a migration for existing databases: `init_db` adds the nullable column if it is missing
(forward-only, idempotent, tested against a previous-version database). Alembic is the next step.

**Dictation is opt-in and says where audio goes.** The Web Speech API is used only where the browser
provides it. In Chrome it sends audio to the vendor's speech service, which matters for health data,
so the button states this. No audio passes through Hurtbeat's own backend.

**Resilience: normalise at the edge, contain failures.** API responses are normalised in one place, so
fields added later default safely if an older backend omits them (e.g. mid-deploy), and every panel
sits in an error boundary, so one rendering bug can't blank the page the patient is typing in. Both
came from a real crash found while verifying in the browser.

**The report uses a print stylesheet, not a PDF library.** The browser's "Save as PDF" produces a
real, searchable PDF with zero extra dependencies, and the report stays ordinary, accessible HTML.
The print CSS sets A4 margins, repeats table headers, avoids splitting rows and starts the full log
on a new page.

**SQLite + `create_all` instead of Postgres + Alembic.** Zero setup for reviewers. The database URL
is configurable and nothing is SQLite-specific apart from the connection flag, so moving to
Postgres plus migrations is the natural next step once the schema starts changing.

### Out of scope (per the brief) and next steps

- **Authentication / authorisation.** The patient ID is chosen in the header as a stand-in. In
  production the ID would come from the authenticated session, never from the request body, and
  every query would be scoped to it.
- Pagination for very long histories (`limit`/cursor on the list endpoint).
- Editing and deleting entries, with an audit trail.
- Alembic migrations, Postgres, and encryption at rest for health data (HIPAA/GDPR).
- A clinician view across patients, and export (PDF/FHIR) for appointments.

---

## Project structure

```
backend/
  app/
    main.py           ASGI entry point
    factory.py        create_app(): wiring, CORS, handlers, routes
    config.py         environment settings
    database.py       engine, session factory, UTCDateTime type
    models.py         SymptomLog ORM model + constraints
    schemas.py        request/response models and validation
    repository.py     data access (all SQL lives here)
    trends.py         pure trend calculations
    errors.py         error envelope + exception handlers
    dependencies.py   DI: session, repository, clock
    domain.py         rules that need "now" (future-timestamp check)
    insights.py       pure rule-based insights + safety alerts
    api/symptoms.py   HTTP routes
  scripts/seed.py     deterministic demo data
  tests/              pytest suite (isolated DB + frozen clock per test)
frontend/
  e2e/                Playwright end-to-end specs
  src/
    api/              fetch client, error classification, endpoints
    hooks/            usePatientData (logs, trend, insights), useHashView, useTheme, useDictation
    components/       form, severity scale, body map, rhythm strip, table, chart, insights, doctor report
    lib/              validation, insight wording, severity bands, formatting
    App.tsx           page layout
docs/DEMO_SCRIPT.md   outline for the demo video
```
