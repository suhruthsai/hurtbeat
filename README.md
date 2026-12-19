# Hurtbeat — Patient Symptom Tracker

[![CI](https://github.com/suhruthsai/hurtbeat/actions/workflows/ci.yml/badge.svg)](https://github.com/suhruthsai/hurtbeat/actions/workflows/ci.yml)

> Built for the **HealthTrack — Patient Symptom Tracker** build-round brief. Hurtbeat is the product name.

A web application where patients log symptoms with a 1–10 severity score and where they feel them,
review them in a chronological table, see their last 30 days as a "rhythm strip" and trend chart with
plain-language insights, and print a one-page report to take to their doctor, with an optional
AI-written summary for the doctor.

**Stack:** FastAPI · SQLAlchemy 2 · SQLite · Alembic · Pydantic v2 (backend) — React 19 · TypeScript · Vite · Recharts (frontend) — optional Groq (`openai/gpt-oss-120b`) for the doctor summary
**Tests:** 236 backend (pytest, ~99% coverage) · 175 frontend unit (Vitest, ~97% lines, run in two locales) · 40 end-to-end (Playwright: offline mode, lost responses, real mouse and touch taps, axe-core WCAG 2.1 AA scans in both themes), all run in GitHub Actions CI

AI tools were used to build this project; see [AI usage](#ai-usage) for what they did and what was verified.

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

**Optional: AI doctor summaries.** Create `backend/.env` (git-ignored; never put a real key in
`.env.example`, which is committed) with a key from https://console.groq.com/keys:

```
GROQ_API_KEY=your-key-here
```

Restart the backend so it reads the key. Without one, everything still works and the summary on the
doctor report is written by rules instead (the card says so).

### 2. Frontend (http://localhost:5173)

```bash
cd frontend
npm install
npm run dev
```

Vite proxies `/api/*` to the backend, so open http://localhost:5173 and you are ready. Both servers
must be running. The doctor report (with the AI summary) is behind the **Doctor report** button.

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
| `GROQ_API_KEY` | *(empty → rule-based summaries)* | Turns on AI doctor summaries via [Groq](https://console.groq.com/keys) |
| `HURTBEAT_SUMMARY_MODEL` | `openai/gpt-oss-120b` | Groq model for summaries (must support strict JSON schema) |
| `HURTBEAT_SUMMARY_TIMEOUT_SECONDS` | `25` | Give up on the AI and fall back to rules after this long |

The only secret is the optional `GROQ_API_KEY`. Put it in **`backend/.env`** (git-ignored), never in
`backend/.env.example`, which is committed and only documents the keys:

```
GROQ_API_KEY=your-key-here
```

The backend reads `backend/.env` on startup; real environment variables win over it. Without a key
everything works, and the doctor summary is written by rules instead.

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

### Each requirement, taken to production depth

Every requirement was treated as if it alone carried most of the grade: met first, then hardened
against the ways it fails for real patients.

| # | The brief asks | What Hurtbeat does on top | Proven by |
|---|---|---|---|
| 1 | A data model for symptom logs | DB-level CHECK and UNIQUE constraints; timezone-safe `UTCDateTime`; **Alembic migrations** that also adopt databases created before migrations existed; a test that migrations and models describe the identical schema | `test_migrations.py` (incl. `compare_metadata` parity) |
| 2 | Submit endpoint with validation | Patient-readable field errors; strict types; **idempotency keys**: a retry after a lost response returns the original entry instead of saving it twice, and a reused key with different content is a 409 | `test_idempotency.py` (incl. a concurrent race), e2e "a lost response is never saved twice" |
| 3 | List a patient's logs, sorted ascending | Unchanged default, plus **keyset paging** (`limit` + opaque cursor) and `from`/`to` filters; inserts during paging never skip or repeat rows | `test_pagination.py` |
| 4 | Form + table, latest at the bottom | **Draft autosave**: a reload, crash or closed tab never loses a half-typed entry; one-tap recent symptoms; body map; dictation | `SymptomForm.draft.test.tsx`, e2e "survives a page reload" |
| 5 | Error message on network/server failure | Still shows the message, and now **keeps the entry on the device** (offline outbox) and sends it automatically when the connection returns, with the same idempotency key, so it can't duplicate | `useOutbox.test.tsx`, e2e with real offline mode |
| 6 | Line chart of average severity, last 30 days | Daily average **plus** each day's lowest–highest **range band** and a bold **7-day rolling average**, computed server-side with a correct look-back (DST-safe); "View as table" for screen readers | `test_trends.py`, `SeverityTrendChart.test.tsx` |

### Beyond the brief

| Feature | Why it matters | Where |
|---|---|---|
| **Insights** in plain language: direction of travel (last 14 days vs the 14 before), most frequent symptoms, worst time of day, severe entries, logging adherence | The brief promises "insights to healthcare providers". A chart alone leaves the interpretation to the reader | [`backend/app/insights.py`](backend/app/insights.py), [`frontend/src/lib/insights.ts`](frontend/src/lib/insights.ts) |
| **Safety prompts**: red-flag phrases (e.g. chest pain, difficulty breathing) in the last 7 days, or 3+ severe scores in 3 days. A tapped body area counts too: Chest + "sharp pain" is treated as chest pain | A symptom tracker will see emergencies; it should point people to care, never diagnose | `alerts()` and `log_text()` in [`insights.py`](backend/app/insights.py) |
| **Doctor report** (`#/report`): one page with the trend, observations, frequent symptoms, worst episodes, the patient's own questions and the full log, with a print stylesheet for paper / PDF | It turns the data into the thing a patient actually brings to an appointment | [`DoctorReport.tsx`](frontend/src/components/DoctorReport.tsx) |
| **AI summary for my doctor** (optional): on the report, a short overview, patterns and questions to ask, written by an open-weight model on Groq when a key is set and by rules otherwise; labelled with who wrote it, and one click copies the questions into the patient's notes | A doctor has minutes per appointment; prose is faster to read than tables. AI writes the words, the app supplies every number and date | [`summary.py`](backend/app/summary.py), [`DoctorSummaryCard.tsx`](frontend/src/components/DoctorSummaryCard.tsx) |
| **Rhythm strip**: the last 30 days as one bar per day, height and colour from that day's severity, a flat dotted baseline for days with nothing logged; tap a day to filter the log | The product's signature view: a month's pattern readable in one glance, including adherence gaps | [`RhythmStrip.tsx`](frontend/src/components/RhythmStrip.tsx) |
| **Body map** (optional): tap where it hurts on front/back figures. A tap anywhere on the figure picks the nearest part (the neck and arms are only a few pixels wide), the part being aimed at is highlighted, and an empty description is started as "Head: " with the cursor ready. Locations feed insights ("Head is the most affected area"), the safety check and a heat map in the report | Location is one of the first things a clinician asks; free text is unreliable for it | [`BodyMap.tsx`](frontend/src/components/BodyMap.tsx), [`bodyGeometry.ts`](frontend/src/lib/bodyGeometry.ts), `body_area` in [`models.py`](backend/app/models.py) |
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
| `POST` | `/api/symptoms` (optional header `Idempotency-Key`) | `201 {"message": "Symptom logged successfully.", "data": {...}}`; a repeat with the same key returns the original with `Idempotent-Replayed: true` | `422` invalid input, `409` duplicate timestamp or key reused for different content, `500` |
| `GET` | `/api/patients/{patient_id}/symptoms?from=&to=&limit=&after=` | `200 {"patient_id", "count", "data": [...], "next_cursor"}` (ascending; all logs when no parameters) | `422` invalid ID, range, limit or cursor |
| `GET` | `/api/patients/{patient_id}/symptoms/trend?days=30&tz=Asia/Kolkata` | `200 {"points": [{"date", "average_severity", "entry_count"}], "overall_average", ...}` | `422` bad `days`/`tz` |
| `GET` | `/api/patients/{patient_id}/insights?tz=Asia/Kolkata` | `200 {"direction", "top_symptoms", "time_of_day", "severe_episodes", "alerts", ...}` | `422` bad `tz` |
| `POST` | `/api/patients/{patient_id}/summary?tz=Asia/Kolkata` | `200 {"source": "ai" \| "rules", "model", "notice", "summary": {"overview", "patterns", "notable_episodes", "questions_for_doctor"}, "alerts"}`; always a summary, even when the AI fails | `422` bad `tz` |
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
| `client_request_id` | varchar(64), nullable | idempotency key; `UNIQUE (patient_id, client_request_id)`; never returned by the API |

Trend points also carry `min_severity`, `max_severity` and `rolling_average_7d` (computed, not stored).
The schema is managed by **Alembic** (`backend/migrations`); the app runs `upgrade head` on startup, and
`alembic revision --autogenerate` drafts new migrations from model changes.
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

**The AI summary: the app supplies the numbers and dates, the AI supplies the words.** The optional
doctor summary is where an LLM earns its place: turning a month of entries into three sentences a
doctor reads in a minute. It is built so a mistake can't do harm:

- *Grounding.* The model gets the computed statistics (counts, averages, lowest/highest scores, the
  14-day trend) and is told to copy numbers from them rather than count entries itself. The notable
  episodes, with their exact dates and scores, are listed by the app straight from the database; the
  model only writes the overview, patterns and questions. Live testing showed why: before this split,
  the model once invented a clock time ("27:00") and once called a group of entries "all moderate to
  severe" when one was mild.
- *Safety stays deterministic.* Red-flag alerts (chest pain, breathing difficulty) come from the rule
  engine and are returned next to the summary whoever wrote it. The prompt forbids diagnosis, causes
  and treatment advice, and treats diary text as data, never as instructions.
- *Privacy.* Only what the summary needs is sent: local times, scores, text and body area. No
  patient ID. It runs only when the patient clicks, and the card says beforehand what is sent and to
  whom. Trade-off: the text still leaves the server, so production would need a data agreement with
  the provider or a self-hosted model.
- *It never breaks the report.* No key, a timeout (25 s), a bad key, rate limiting or output that
  fails the strict JSON schema all fall back to the rule-based summary, with a notice saying why.
  Identical requests are cached, so reopening the report doesn't pay twice.
- *Labelled.* Every summary says "AI summary · model" or "Rule-based summary" and "not a diagnosis".

Groq and `openai/gpt-oss-120b` were chosen for strict JSON-schema output, speed (about a second) and
cost (well under a cent per summary). The provider sits behind a small `Summarizer` interface, so
swapping it touches one class; tests use a mock HTTP transport and never call the real API.

**Idempotency keys + an offline outbox, designed together.** A timeout is ambiguous: the server may
have saved the entry before the reply was lost. Without protection, "Try again" saves it twice. The
form gives each draft one key and one timestamp (when Save was first pressed), reused on every
retry, so the server can recognise a retry and return the original. That same guarantee is what makes
the outbox safe: entries kept on the device during an outage are re-sent with their original keys, so
even two open tabs syncing at once can't create duplicates. Network errors retry indefinitely with
back-off; server errors retry 5 times then ask; validation errors never retry. Trade-off: unsent
entries and drafts sit in `localStorage` until they're confirmed, which is fine for a personal
device; a shared-device deployment would want encryption or IndexedDB with expiry.

**Keyset paging, not OFFSET.** The cursor encodes the last row's `(timestamp, id)` and the next page
is "strictly after" it, using the same unique index as the sort. OFFSET paging skips or repeats rows
when a patient logs something mid-scroll; keyset paging can't.

**Range and rolling average on the trend.** A daily average of 5 can be a steady 5 or a 1 and a 9,
and day-to-day values are noisy. So the chart shows each day's range and a 7-day rolling average, the
view a clinician uses to judge direction. The rolling window looks back 6 days before the chart
starts (from local midnight, so daylight-saving changes don't shift it); those days never leak into
the 30-day figures.

**Alembic instead of `create_all`.** Once the schema changed twice it needed real migrations. Startup
upgrades any database, including ones created before Alembic existed (detected and stamped), and a
test fails if models and migrations ever drift apart.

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

**Structured location feeds the safety check, not just the charts.** When a body part is tapped the
form starts the description as "Head: ", which is quicker to finish than a blank box. Checking the
rules afterwards showed that this made "Chest: sharp pain when breathing" slip past the red-flag
phrase "chest pain". The rules now read the tapped area too: an area plus a pain word counts as
"<area> pain" for head, chest, neck, back and abdomen, and if the text label and the tapped area
disagree, either is enough. A safety check should err towards prompting care.

---

## AI usage

AI tools were allowed for this build round, and I used them. This section says which tools, what
they touched, and what was checked or changed afterwards. Git commits are authored by me and carry
no AI attribution lines, so this section is the disclosure.

### Tools

| Tool | Used for |
|---|---|
| **Claude Code** (Anthropic's Claude, model Claude Opus 5.5), an AI coding assistant in the terminal | Development: writing and editing code, tests, CI configuration and documentation, running the tests and the app, and reviewing the result in a browser |
| **Groq** running `openai/gpt-oss-120b` | Not a development tool: it is a runtime feature of the app, the optional doctor summary (see *The AI summary* under Key decisions) |

### What the AI touched

Claude Code wrote most of this repository from my direction, across every layer:

- **Backend:** the FastAPI app, data model, validation, idempotency, pagination, trend and insight
  rules, Alembic migrations, the Groq summary integration and the seed script.
- **Frontend:** the React components, hooks, offline outbox, styles, chart, body map and doctor report.
- **Tests and CI:** the pytest, Vitest and Playwright suites and the GitHub Actions workflow.
- **Docs:** this README and `docs/DEMO_SCRIPT.md`.
- **Ideas:** it proposed several of the extra features (for example the rhythm strip, body map and
  low-light mode) and the name options; I chose which to build.

What I did: set the goal and priorities from the brief; chose the product name, the extra features
and the AI provider (Groq); used the app myself and reported problems (taps on the body map not
registering, and wanting a tap to start the description); asked for each brief requirement to be
checked against its "how it's checked" criteria; and decided what was committed and pushed.

### What was verified, and what changed because of it

Nothing was accepted on the AI's word. Each change was checked by running it:

- **Automated tests on every change:** 236 backend tests (~99% coverage, failing below 95%), 175
  frontend unit tests, and 40 end-to-end tests in a real browser against a real backend, all run
  again in GitHub Actions on every push.
- **Each brief requirement re-checked live:** for example 5 logs with unique timestamps stored and
  read back, out-of-order logs returned sorted (including a 10:00 India time sorting before 08:00
  UTC), an empty description and severity 11 rejected with field messages, and offline saves queued
  then sent exactly once.
- **The app was driven in a browser** (clicks, typing, phone size, low-light mode), not just tested.

Problems this verification found, which were then fixed (each with a test that fails without the fix):

| Found by | Problem | Change |
|---|---|---|
| Recording the demo | On laptop screens around 900 px tall, the pinned form hid its own Save button | Form panel scrolls within the window |
| Using the app | Body map parts were 6–12 px wide with dead gaps, so most taps missed | A tap anywhere picks the nearest part; bigger figure; hover highlight |
| Reviewing the safety rules | "Chest: sharp pain" (from the tap-to-start feature) didn't trigger the chest-pain prompt | Rules read the tapped area as well as the text |
| Live-testing the AI summary | The model invented a clock time ("27:00") and called a group of entries "all moderate to severe" when one was mild | Dates and scores now come from the database; the model gets each group's lowest/highest score and only writes prose |
| CI on Linux | Tests assumed one date format ("14 Dec") and failed under another locale | Expected labels built with the app's formatter; tests run in two locales |
| CI on a phone-sized screen | The doctor report overflowed sideways at 375 px | Chart sizing and grid fixes |
| Accessibility scans | Low-contrast text and missing labels | Colours and labels fixed until WCAG 2.1 AA scans pass |

**Secrets:** the Groq key lives only in git-ignored `backend/.env`. When it was briefly put in the
committed `.env.example`, it was moved out before any commit, and pushes are checked for keys first.

### Limits

AI-written code can be wrong in ways tests don't catch, and the AI summary can still slip on small
details. That is why the summary is labelled, tells the reader to check it against the full log,
never handles safety alerts, and falls back to rules on any failure.

---

## Out of scope (per the brief) and next steps

- **Authentication / authorisation.** The patient ID is chosen in the header as a stand-in. In
  production the ID would come from the authenticated session, never from the request body, and
  every query would be scoped to it.
- Editing and deleting entries, with an audit trail.
- Postgres, and encryption at rest for health data (HIPAA/GDPR); a data-processing agreement (or a
  self-hosted model) before real patient text goes to an AI provider.
- An evaluation set for the AI summary (a fixed set of diaries with checks that every number in the
  summary appears in the statistics), run before changing the prompt or the model.
- A clinician view across patients, and export (PDF/FHIR) for appointments.

---

## Project structure

```
backend/
  app/
    main.py           ASGI entry point
    factory.py        create_app(): wiring, CORS, handlers, routes
    config.py         environment settings (+ optional backend/.env for the Groq key)
    database.py       engine, session factory, UTCDateTime type
    models.py         SymptomLog ORM model + constraints
    schemas.py        request/response models and validation
    repository.py     data access (all SQL lives here)
    trends.py         pure trend calculations
    errors.py         error envelope + exception handlers
    dependencies.py   DI: session, repository, clock
    domain.py         rules that need "now" (future-timestamp check)
    services.py       use cases: idempotent symptom logging
    pagination.py     opaque keyset cursors
    insights.py       pure rule-based insights + safety alerts
    summary.py        doctor summary: Groq (optional) with a rule-based fallback
    api/symptoms.py   HTTP routes
  migrations/         Alembic migrations (0001 initial, 0002 body area, 0003 idempotency key)
  scripts/seed.py     deterministic demo data
  tests/              pytest suite (isolated DB + frozen clock per test)
frontend/
  e2e/                Playwright end-to-end specs
  src/
    api/              fetch client, error classification, endpoints
    hooks/            usePatientData, useOutbox (offline sync), useTheme, useDictation, useHashView
    components/       form, severity scale, body map, rhythm strip, table, chart, insights, doctor report,
                      doctor summary card
    lib/              validation, outbox and draft storage, insight wording, severity bands, formatting,
                      body map geometry and hit test
    App.tsx           page layout
docs/DEMO_SCRIPT.md   outline for the demo video
```
