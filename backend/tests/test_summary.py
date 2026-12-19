"""Doctor summary: an AI model on Groq when configured, rules otherwise, never an error.

The AI is never called for real: GroqSummarizer gets an httpx MockTransport, and
the endpoint tests swap the summarizer through the FastAPI dependency.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from datetime import date, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import Settings, load_settings, read_env_file
from app.dependencies import get_summarizer
from app.factory import create_app
from app.insights import build_insights
from app.models import SymptomLog
from app.summary import (
    DoctorSummary,
    GroqSummarizer,
    SummaryFacts,
    SummaryUnavailableError,
    rule_based_summary,
    summarize,
)
from tests.conftest import FROZEN_NOW, make_payload

UTC = ZoneInfo("UTC")
GOOD = {
    "overview": "Headaches on most days, mostly moderate, easing over the last two weeks.",
    "patterns": ["Headache is the most frequent symptom.", "Worse in the evening."],
    "questions_for_doctor": ["Should I keep taking the new medication?"],
}


def log(days_ago: float, severity: int, description: str = "Throbbing headache", area: str | None = "head") -> SymptomLog:
    return SymptomLog(
        id=int(days_ago * 100) + severity,
        patient_id="patient-001",
        description=description,
        severity=severity,
        timestamp=FROZEN_NOW - timedelta(days=days_ago),
        body_area=area,
    )


def facts_for(logs: list[SymptomLog]) -> SummaryFacts:
    found = build_insights(logs, FROZEN_NOW, UTC)
    scores = [entry.severity for entry in logs]
    return SummaryFacts(
        period_days=30,
        start_date=date(2026, 11, 17),
        end_date=date(2026, 12, 16),
        zone=UTC,
        logs=logs,
        insights=found,
        average_severity=round(sum(scores) / len(scores), 1) if scores else None,
        days_logged=len({entry.timestamp.date() for entry in logs}),
    )


def groq_reply(content: dict[str, object] | str | None, finish_reason: str = "stop") -> dict[str, object]:
    text = content if content is None or isinstance(content, str) else json.dumps(content)
    return {
        "id": "chatcmpl-1",
        "object": "chat.completion",
        "model": "openai/gpt-oss-120b",
        "choices": [{"index": 0, "finish_reason": finish_reason, "message": {"role": "assistant", "content": text}}],
    }


def groq(handler: Callable[[httpx.Request], httpx.Response]) -> GroqSummarizer:
    return GroqSummarizer(
        api_key="test-key",
        model="openai/gpt-oss-120b",
        base_url="https://api.groq.test/openai/v1",
        timeout_seconds=5,
        transport=httpx.MockTransport(handler),
    )


SAMPLE = [log(20, 8), log(18, 7, "Nausea with headache", "abdomen"), log(15, 6), log(9, 4), log(6, 3), log(2, 3)]


# --- rules -------------------------------------------------------------------


def test_rules_summary_uses_only_computed_numbers() -> None:
    summary = rule_based_summary(facts_for(SAMPLE))

    assert summary.overview.startswith("6 entries on 6 of the last 30 days, average severity 5.2 (moderate).")
    assert "Severity is down" in summary.overview
    assert any(p.startswith("Most frequent: headache") for p in summary.patterns)
    assert summary.notable_episodes[0].endswith("Throbbing headache (8/10)")
    assert summary.questions_for_doctor


def test_rules_summary_for_an_empty_period() -> None:
    summary = rule_based_summary(facts_for([]))

    assert summary.overview == "No symptoms were logged in the last 30 days."
    assert summary.patterns == summary.notable_episodes == summary.questions_for_doctor == []


def test_rules_summary_singular_wording() -> None:
    summary = rule_based_summary(facts_for([log(1, 8)]))

    assert summary.overview.startswith("1 entry on 1 of the last 30 days")
    assert "1 severe entry (7 or higher)." in summary.patterns


def test_rules_summary_describes_worsening_with_a_question() -> None:
    worsening = [log(25, 2), log(22, 3), log(18, 2), log(10, 7), log(6, 8), log(2, 8)]

    summary = rule_based_summary(facts_for(worsening))

    assert "Severity is up" in summary.overview
    assert summary.questions_for_doctor[0].startswith("My symptoms have been getting worse")


def test_rules_summary_describes_stable_and_not_enough_data() -> None:
    stable = [log(25, 5), log(22, 5), log(18, 5), log(10, 5), log(6, 5), log(2, 5)]

    assert "broadly stable" in rule_based_summary(facts_for(stable)).overview
    assert "aren't enough entries" in rule_based_summary(facts_for([log(3, 4), log(1, 5)])).overview
    assert rule_based_summary(facts_for([log(1, 2, area=None)])).questions_for_doctor == [
        "Is there anything else you'd like me to track?"
    ]


def test_rules_summary_mentions_the_worst_time_of_day() -> None:
    # 12:00 UTC entries are afternoon; shifting by 9 hours makes them evening.
    evening = [log(d - 0.375, 8) for d in (9, 7, 5)]
    afternoon = [log(d, 3) for d in (8, 6, 4)]

    summary = rule_based_summary(facts_for(evening + afternoon))

    assert any(p.startswith("Worse in the evening") for p in summary.patterns)
    assert "Is there a reason my symptoms are worse in the evening?" in summary.questions_for_doctor


# --- choosing who writes it -------------------------------------------------------


class FakeSummarizer:
    model = "test-model"

    def __init__(self, error: str | None = None) -> None:
        self.calls = 0
        self.error = error

    def summarize(self, facts: SummaryFacts) -> DoctorSummary:
        self.calls += 1
        if self.error:
            raise SummaryUnavailableError(self.error)
        return DoctorSummary.model_validate({**GOOD, "notable_episodes": []})


def test_no_entries_never_calls_the_ai() -> None:
    ai = FakeSummarizer()

    result = summarize(facts_for([]), ai)

    assert (result.source, result.notice, ai.calls) == ("rules", None, 0)


def test_without_a_key_rules_are_used_and_say_why() -> None:
    result = summarize(facts_for(SAMPLE), None)

    assert result.source == "rules"
    assert result.notice is not None and "aren't set up" in result.notice


def test_ai_failure_falls_back_with_the_reason() -> None:
    result = summarize(facts_for(SAMPLE), FakeSummarizer(error="The AI service took too long to respond."))

    assert result.source == "rules"
    assert result.notice == "The AI service took too long to respond. Showing a summary built from rules instead."


# --- GroqSummarizer against a mock Groq API ---------------------------------------


def test_request_is_private_strict_and_structured() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json=groq_reply(GOOD))

    summary = groq(handler).summarize(facts_for(SAMPLE))

    assert summary.overview == GOOD["overview"]
    # Dates and scores are never left to the AI: episodes come from the database.
    assert summary.notable_episodes == ["26 Nov, 12:00: Throbbing headache (8/10)", "28 Nov, 12:00: Nausea with headache (7/10)"]
    assert "notable_episodes" not in json.loads(seen[0].content)["response_format"]["json_schema"]["schema"]["properties"]
    request = seen[0]
    assert request.url == "https://api.groq.test/openai/v1/chat/completions"
    assert request.headers["authorization"] == "Bearer test-key"
    body = json.loads(request.content)
    assert body["model"] == "openai/gpt-oss-120b"
    assert body["response_format"]["type"] == "json_schema"
    assert body["response_format"]["json_schema"]["strict"] is True
    schema = body["response_format"]["json_schema"]["schema"]
    assert schema["additionalProperties"] is False
    assert set(schema["required"]) == set(schema["properties"])  # Groq strict mode needs every field required
    system, user = body["messages"]
    assert system["role"] == "system" and "Do not diagnose" in system["content"]
    assert "copy the numbers from \"stats\"" in system["content"]
    assert "patient-001" not in user["content"]  # no patient identifier leaves the server
    assert '"description": "Nausea with headache"' in user["content"]
    stats = json.loads(user["content"].split("\n", 1)[1])["stats"]
    headache = next(t for t in stats["top_symptoms"] if t["symptom"] == "Headache")
    assert (headache["lowest_severity"], headache["highest_severity"]) == (3, 8)  # ranges are given, not guessed
    assert stats["body_areas"][0]["lowest_severity"] == 3


def test_identical_facts_are_answered_from_cache() -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, json=groq_reply(GOOD))

    summarizer = groq(handler)
    summarizer.summarize(facts_for(SAMPLE))
    summarizer.summarize(facts_for(SAMPLE))
    summarizer.summarize(facts_for(SAMPLE[:3]))

    assert calls == 2


def test_cache_is_bounded() -> None:
    summarizer = GroqSummarizer(
        api_key="k", model="m", base_url="https://api.groq.test/openai/v1", timeout_seconds=5, cache_size=1,
        transport=httpx.MockTransport(lambda r: httpx.Response(200, json=groq_reply(GOOD))),
    )
    summarizer.summarize(facts_for(SAMPLE))
    summarizer.summarize(facts_for(SAMPLE[:2]))

    assert len(summarizer._cache) == 1


def test_overlong_lists_are_trimmed_not_rejected() -> None:
    noisy = {**GOOD, "patterns": [f"Pattern {i}" for i in range(9)], "questions_for_doctor": ["", "Q1?", "Q2?", "Q3?", "Q4?"]}

    summary = groq(lambda r: httpx.Response(200, json=groq_reply(noisy))).summarize(facts_for(SAMPLE))

    assert len(summary.patterns) == 4
    assert summary.questions_for_doctor == ["Q1?", "Q2?", "Q3?"]


def raises_timeout(request: httpx.Request) -> httpx.Response:
    raise httpx.ReadTimeout("slow", request=request)


def raises_connect(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("down", request=request)


@pytest.mark.parametrize(
    ("handler", "reason"),
    [
        (raises_timeout, "took too long"),
        (raises_connect, "couldn't be reached"),
        (lambda r: httpx.Response(401, json={"error": "bad key"}), "rejected the API key"),
        (lambda r: httpx.Response(429), "rate limited"),
        (lambda r: httpx.Response(503), "returned an error (503)"),
        (lambda r: httpx.Response(400, json={"error": {"message": "Generated JSON does not match the expected schema."}}), "expected format"),
        (lambda r: httpx.Response(400, json={"error": {"message": "bad request"}}), "returned an error (400)"),
        (lambda r: httpx.Response(200, text="<html>"), "unreadable reply"),
        (lambda r: httpx.Response(200, json=groq_reply(GOOD, finish_reason="length")), "incomplete"),
        (lambda r: httpx.Response(200, json=groq_reply(None)), "empty reply"),
        (lambda r: httpx.Response(200, json={"choices": []}), "empty reply"),
        (lambda r: httpx.Response(200, json=["not", "an", "object"]), "empty reply"),
        (lambda r: httpx.Response(200, json=groq_reply("not json")), "expected format"),
        (lambda r: httpx.Response(200, json=groq_reply("[1, 2]")), "expected format"),
        (lambda r: httpx.Response(200, json=groq_reply({"overview": "only this"})), "expected format"),
    ],
)
def test_every_failure_becomes_a_readable_reason(handler: Callable[[httpx.Request], httpx.Response], reason: str) -> None:
    with pytest.raises(SummaryUnavailableError, match=re.escape(reason)):
        groq(handler).summarize(facts_for(SAMPLE))


# --- the endpoint -------------------------------------------------------------


def test_endpoint_without_key_returns_rules_summary(client: TestClient) -> None:
    client.post("/api/symptoms", json=make_payload(description="Throbbing headache", severity=8))

    body = client.post("/api/patients/patient-001/summary").json()

    assert body["source"] == "rules"
    assert body["model"] is None
    assert "aren't set up" in body["notice"]
    assert body["total_entries"] == 1
    assert body["summary"]["overview"].startswith("1 entry on 1 of the last 30 days")


def test_endpoint_uses_the_ai_and_keeps_rule_alerts(app: FastAPI, client: TestClient) -> None:
    app.dependency_overrides[get_summarizer] = lambda: FakeSummarizer()
    client.post("/api/symptoms", json=make_payload(description="Chest pain when climbing stairs", severity=6))

    body = client.post("/api/patients/patient-001/summary", params={"tz": "Asia/Kolkata"}).json()

    assert (body["source"], body["model"], body["notice"]) == ("ai", "test-model", None)
    assert body["summary"]["overview"] == GOOD["overview"]
    assert body["timezone"] == "Asia/Kolkata"
    assert [a["level"] for a in body["alerts"]] == ["urgent"]  # safety never depends on the AI


def test_endpoint_falls_back_when_the_ai_fails(app: FastAPI, client: TestClient) -> None:
    app.dependency_overrides[get_summarizer] = lambda: FakeSummarizer(error="The AI service is busy (rate limited). Try again shortly.")
    client.post("/api/symptoms", json=make_payload())

    body = client.post("/api/patients/patient-001/summary").json()

    assert body["source"] == "rules"
    assert body["notice"].startswith("The AI service is busy")


def test_summary_is_post_only(client: TestClient) -> None:
    response = client.get("/api/patients/patient-001/summary")

    assert response.status_code == 405
    assert "error" in response.json()


def test_invalid_timezone_is_rejected(client: TestClient) -> None:
    response = client.post("/api/patients/patient-001/summary", params={"tz": "Mars/Base"})

    assert response.status_code == 422


# --- configuration -----------------------------------------------------------------


def test_key_is_hidden_from_settings_repr() -> None:
    assert "secret-value" not in repr(Settings(groq_api_key="secret-value"))


def test_settings_read_from_environment() -> None:
    settings = load_settings(
        env_file=None,
        environ={
            "GROQ_API_KEY": "  env-key  ",
            "HURTBEAT_SUMMARY_MODEL": "openai/gpt-oss-20b",
            "HURTBEAT_SUMMARY_TIMEOUT_SECONDS": "not-a-number",
        },
    )

    assert settings.groq_api_key == "env-key"
    assert settings.summary_model == "openai/gpt-oss-20b"
    assert settings.summary_timeout_seconds == 25.0


def test_blank_or_negative_settings_fall_back_to_defaults() -> None:
    settings = load_settings(env_file=None, environ={"GROQ_API_KEY": "   ", "HURTBEAT_SUMMARY_TIMEOUT_SECONDS": "-3"})

    assert settings.groq_api_key is None
    assert settings.summary_timeout_seconds == 25.0
    assert settings.summary_model == "openai/gpt-oss-120b"


def test_dotenv_file_fills_in_but_never_overrides_the_environment(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "# local secrets\n"
        "GROQ_API_KEY='from-file'\n"
        "export HURTBEAT_SUMMARY_MODEL=openai/gpt-oss-20b\n"
        "not a setting\n"
        "=no-key\n",
        encoding="utf-8",
    )

    from_file = load_settings(env_file=env_file, environ={})
    overridden = load_settings(env_file=env_file, environ={"GROQ_API_KEY": ""})

    assert from_file.groq_api_key == "from-file"
    assert from_file.summary_model == "openai/gpt-oss-20b"
    assert overridden.groq_api_key is None  # an explicitly blank variable wins (used by the e2e tests)


def test_missing_dotenv_file_is_fine(tmp_path: Path) -> None:
    assert read_env_file(tmp_path / "nope.env") == {}


def test_app_builds_a_groq_summarizer_only_with_a_key(tmp_path: Path) -> None:
    with_key = create_app(Settings(database_url=f"sqlite:///{tmp_path / 'a.db'}", groq_api_key="k"))
    without = create_app(Settings(database_url=f"sqlite:///{tmp_path / 'b.db'}"))
    try:
        assert isinstance(with_key.state.summarizer, GroqSummarizer)
        assert without.state.summarizer is None
        with TestClient(with_key):  # lifespan closes the HTTP client on shutdown
            pass
    finally:
        with_key.state.engine.dispose()
        without.state.engine.dispose()
