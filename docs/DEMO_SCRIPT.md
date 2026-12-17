# Demo video outline (about 6–8 minutes)

Before recording: `python -m scripts.seed --reset`, start the backend and frontend, and open
http://localhost:5173 and http://127.0.0.1:8000/docs in two tabs.

## 1. What it is (30 s)
- Hurtbeat: patients log symptoms with a 1–10 severity; clinicians get a clean timeline and a 30-day trend.
- Stack: FastAPI + SQLAlchemy + SQLite, React + TypeScript + Recharts. About 150 automated tests, including a Playwright end-to-end suite, run in CI.

## 2. Product walkthrough (1.5 min)
1. The chart shows the seeded migraine pattern: worsening, then improving after treatment started.
   Point out the summary row (30-day average, peak, adherence).
2. Log a symptom: description, severity scale (mild/moderate/severe bands with anchor text), "Just now".
   Save. The row appears **at the bottom** of the table, highlighted, and the chart updates.
3. Submit with an empty description and no severity → inline messages, nothing sent.
4. Open DevTools → Network → "Offline" and log a symptom → the error message appears, the entry shows
   at the bottom as "Waiting to send", and the banner says you're offline. Go back online → it sends
   itself. Explain the idempotency key: the retry is the *same* submission, so a lost response can
   never be saved twice.
4b. Half-type an entry and reload the page → "Draft restored". Nothing is ever lost.
5. Back-date an entry with "Earlier" → it lands in its chronological position, not at the end.
6. Rhythm strip: point out the red early days, the amber middle and the green recovery, and the gaps
   where nothing was logged. Click the 10/10 day → the log filters to that episode.
7. Log a symptom with the body map (tap "Head" on the figure); note R/L are the patient's own sides.
   Tap a "Recent" chip → description and location refill in one tap. Mention dictation.
8. Insights panel: "Severity is down 32%" (the seeded treatment effect), most frequent symptom,
   severe entries. Log "Chest pain when climbing stairs" → an urgent safety prompt appears.
9. Click **Doctor report** → walk the page top to bottom (rhythm strip, body heat map, severe
   episodes), type a question for the doctor, then Print → show the clean A4 preview.
10. Toggle **Low-light** → explain why: migraine and photophobia patients; no white flash on load.
11. Narrow the window to phone width → the log restacks, nothing scrolls sideways.

## 3. Architecture (1.5 min) — show the README diagram
- Layered backend: routes (thin) → schemas (validation) → repository (only SQL) → model.
  Trends are pure functions. Errors use one envelope.
- Frontend: `api/client.ts` classifies failures → `usePatientData` hook manages state → presentational components.
- Why the trend is computed on the server: timezone-correct day boundaries, one source of truth.

## 4. Code walkthrough (2–3 min)
1. `backend/app/schemas.py`: `SymptomCreate`: StrictInt severity, blank-description check, future-timestamp check.
   Then in `/docs`, POST `severity: 11` and `description: "  "` → 422 with both field messages.
2. `backend/app/models.py` + `database.py`: CHECK/UNIQUE constraints; the `UTCDateTime` type and why
   (SQLite drops timezones, and sorting must be chronological); Alembic on startup.
2b. `backend/app/services.py` (`log_symptom`): idempotency in ~30 lines, including the race where two
   retries arrive together and the unique constraint decides.
3. `backend/app/repository.py`: `list_for_patient` orders by timestamp, then id.
4. `backend/app/trends.py`: window in the patient's timezone; empty days are `None`, not 0.
   `backend/app/insights.py`: each rule has a threshold and a minimum-data guard; red-flag alerts.
5. `frontend/src/api/client.ts`: timeout via AbortController, mapping to error kinds, never showing 5xx text.
5b. `frontend/src/hooks/useOutbox.ts`: the sync loop, with back-off, which errors retry and which don't,
   and why two tabs can't duplicate.
5c. `backend/app/trends.py`: the 7-day rolling average and the DST-safe look-back.
6. `frontend/src/components/SymptomForm.tsx`: clears only after success; retry; double-submit guard.

## 5. Testing (45 s)
- Run `pytest --cov`, `npm run coverage` and `npm run e2e` (or show a green CI run). Highlight: the 5-unique-timestamp test, the ordering test with mixed
  offsets, the parametrised invalid-input table, and the frontend network-failure + retry test.

## 6. Trade-offs and next steps (45 s)
- Rule-based insights instead of an LLM: reproducible, testable, can't invent facts. An LLM could
  later help with symptom grouping behind the same tested interface.
- SQLite/create_all vs Postgres/Alembic; Python vs SQL aggregation; patient ID as an auth stand-in.
- Next: authentication with patient-scoped queries, pagination, edit/delete with audit, clinician view, FHIR export.
