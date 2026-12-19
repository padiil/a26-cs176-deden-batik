"""Gemini path of POST /summary. The Gemini API is replaced by httpx.MockTransport: no network."""

import json
from collections.abc import Callable, Iterator

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.gemini import get_transport
from app.main import app
from app.summary import canonical_number
from tests.test_contract import assert_matches_spec, example

MODEL = "gemini-test-flash"
GOOD_ANSWER = {
    "summary": (
        "Pada Juni 2026 terjual 2.140 potong dari 64 baris pesanan. Ondel paling laku dengan 360 potong "
        "(16,8%), disusul Garis sebanyak 225 potong. Sebagian besar pembeli dari Jakarta (71%). "
        "Untuk bulan Juli 2026, permintaan Ondel diperkirakan turun ke kisaran 240–380 potong."
    ),
    "recommendations": [
        "Tahun ajaran baru dimulai 1 Juli, jadi siapkan stok Ondel lebih awal.",
        "Permintaan Ondel diperkirakan turun (240–380 potong), jadi tahan produksi baru dan habiskan stok dulu.",
        "Sebagian besar pesanan datang dari Jakarta (71,0%), jadi utamakan promosi dan pengiriman ke sana.",
    ],
}

Handler = Callable[[httpx.Request], httpx.Response]


def gemini_reply(answer: dict | str, finish_reason: str = "STOP") -> httpx.Response:
    text = answer if isinstance(answer, str) else json.dumps(answer, ensure_ascii=False)
    return httpx.Response(
        200,
        json={"candidates": [{"content": {"role": "model", "parts": [{"text": text}]}, "finishReason": finish_reason}]},
    )


@pytest.fixture
def use_gemini(monkeypatch) -> Iterator[Callable[[Handler], list[httpx.Request]]]:
    """Configure Gemini and route its HTTP calls to a handler; returns the captured requests."""
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    monkeypatch.setenv("GEMINI_MODEL", MODEL)
    get_settings.cache_clear()
    seen: list[httpx.Request] = []

    def install(handler: Handler) -> list[httpx.Request]:
        def record(request: httpx.Request) -> httpx.Response:
            seen.append(request)
            return handler(request)

        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(record)
        return seen

    yield install
    app.dependency_overrides.pop(get_transport, None)
    get_settings.cache_clear()


def post_summary(spec: dict, auth: dict, req: dict | None = None) -> dict:
    res = TestClient(app).post("/summary", json=req or example(spec, "/summary"), headers=auth)
    assert res.status_code == 200
    body = res.json()
    assert_matches_spec(spec, "/summary", "post", 200, body)
    return body


def test_gemini_answer_is_used(use_gemini, spec, auth):
    seen = use_gemini(lambda _: gemini_reply(GOOD_ANSWER))
    body = post_summary(spec, auth)

    assert body["source"] == "gemini"
    assert body["fallback_reason"] is None
    assert body["model"] == MODEL
    assert body["summary"] == GOOD_ANSWER["summary"]
    assert body["recommendations"] == GOOD_ANSWER["recommendations"]
    assert body["directions"] == [{"series_id": "ondel", "direction": "turun"}]

    (request,) = seen
    assert request.url.path == f"/v1beta/models/{MODEL}:generateContent"
    assert request.headers["x-goog-api-key"] == "fake-key"
    assert "fake-key" not in str(request.url)
    sent = json.loads(request.content)
    assert sent["generationConfig"]["responseMimeType"] == "application/json"
    # Few-shot pair, then the real facts with directions and pre-formatted numbers.
    assert [c["role"] for c in sent["contents"]] == ["user", "model", "user"]
    prompt = sent["contents"][-1]["parts"][0]["text"]
    for fragment in ['"Ondel"', '"16,8%"', '"240–380 potong"', '"turun"', '"bulan Juli 2026"', "Menjelang Tahun ajaran baru"]:
        assert fragment in prompt


def test_gemini_is_not_called_when_not_configured(monkeypatch, use_gemini, spec, auth):
    seen = use_gemini(lambda _: gemini_reply(GOOD_ANSWER))
    monkeypatch.setenv("GEMINI_MODEL", "")
    get_settings.cache_clear()
    body = post_summary(spec, auth)
    assert (body["source"], body["fallback_reason"], body["model"]) == ("template", None, None)
    assert seen == []


def test_period_without_orders_skips_gemini(use_gemini, spec, auth):
    seen = use_gemini(lambda _: gemini_reply(GOOD_ANSWER))
    req = example(spec, "/summary")
    req["facts"].update(total_quantity=0, total_order_lines=0, top_motifs=[], top_cities=[], forecasts=[])
    body = post_summary(spec, auth, req)
    assert body["source"] == "template"
    assert body["recommendations"] == []
    assert seen == []


def _raise(exc: Exception) -> Handler:
    def handler(request: httpx.Request) -> httpx.Response:
        raise exc

    return handler


@pytest.mark.parametrize(
    ("handler", "reason"),
    [
        (_raise(httpx.ReadTimeout("slow")), "GEMINI_TIMEOUT"),
        (_raise(httpx.ConnectTimeout("slow")), "GEMINI_TIMEOUT"),
        (lambda _: httpx.Response(429, json={"error": {"status": "RESOURCE_EXHAUSTED"}}), "GEMINI_QUOTA_EXCEEDED"),
        (lambda _: httpx.Response(500, json={"error": {"status": "INTERNAL"}}), "GEMINI_ERROR"),
        (lambda _: httpx.Response(403, json={"error": {"status": "PERMISSION_DENIED"}}), "GEMINI_ERROR"),
        (_raise(httpx.ConnectError("dns")), "GEMINI_ERROR"),
        (lambda _: httpx.Response(200, json={"promptFeedback": {"blockReason": "SAFETY"}}), "GEMINI_ERROR"),
        (lambda _: gemini_reply('{"summary": "terpotong', finish_reason="MAX_TOKENS"), "GEMINI_OUTPUT_REJECTED"),
    ],
    ids=["read-timeout", "connect-timeout", "quota-429", "server-500", "bad-key-403", "network", "blocked", "not-json"],
)
def test_gemini_failure_falls_back_to_template(use_gemini, spec, auth, handler, reason):
    use_gemini(handler)
    body = post_summary(spec, auth)
    assert body["source"] == "template"
    assert body["fallback_reason"] == reason
    assert body["model"] is None
    assert body["summary"].startswith("Juni 2026: motif paling banyak dipesan adalah Ondel")
    assert len(body["recommendations"]) == 3


@pytest.mark.parametrize(
    ("change", "why"),
    [
        ({"summary": GOOD_ANSWER["summary"] + " Omzet naik 25% dibanding bulan lalu."}, "invented number"),
        ({"recommendations": [*GOOD_ANSWER["recommendations"][:2], "Siapkan 500 potong Ondel untuk Juli."]}, "invented number in action"),
        ({"recommendations": GOOD_ANSWER["recommendations"][:2]}, "dropped an action"),
        ({"recommendations": [*GOOD_ANSWER["recommendations"], "Buka toko online."]}, "added an action"),
        ({"recommendations": [*GOOD_ANSWER["recommendations"][:2], "x" * 201]}, "action too long"),
        ({"summary": "kata " * 131}, "summary too long"),
        ({"summary": ""}, "empty summary"),
        ({"recommendations": "bukan list"}, "wrong type"),
    ],
)
def test_bad_gemini_output_is_rejected(use_gemini, spec, auth, change, why):
    use_gemini(lambda _: gemini_reply({**GOOD_ANSWER, **change}))
    body = post_summary(spec, auth)
    assert body["source"] == "template", why
    assert body["fallback_reason"] == "GEMINI_OUTPUT_REJECTED"


def test_dummy_note_is_added_when_gemini_omits_it(use_gemini, spec, auth):
    use_gemini(lambda _: gemini_reply(GOOD_ANSWER))
    req = example(spec, "/summary")
    req["facts"]["data_source"] = "mixed"
    body = post_summary(spec, auth, req)
    assert body["source"] == "gemini"
    assert body["summary"].endswith("Catatan: data ini mengandung data dummy.")


def test_weekly_label_numbers_are_allowed(use_gemini, spec, auth):
    """'minggu 29 Juni 2026' comes from the week's Monday, not from facts; it must still pass."""
    req = example(spec, "/summary")
    req["facts"]["forecasts"][0].update(granularity="week", next_period="2026-W27", value=400, lower=300, upper=500)
    answer = {
        "summary": "Juni 2026: Ondel paling laku (360 potong). Untuk minggu 29 Juni 2026 perkiraannya naik, 300–500 potong.",
        "recommendations": [
            "Tahun ajaran baru mulai 1 Juli, siapkan stok Ondel lebih awal.",
            "Tambah stok Ondel untuk minggu 29 Juni 2026, perkiraannya 300–500 potong.",
            "Sebagian besar pesanan dari Jakarta (71%), utamakan promosi dan pengiriman ke sana.",
        ],
    }
    use_gemini(lambda _: gemini_reply(answer))
    body = post_summary(spec, auth, req)
    assert body["source"] == "gemini", body["fallback_reason"]


@pytest.mark.parametrize(
    ("token", "expected"),
    [("2.140", "2140"), ("16,8", "16,8"), ("16.8", "16,8"), ("71,0", "71"), ("07", "7"), ("1.196", "1196"), ("380", "380")],
)
def test_canonical_number(token, expected):
    assert canonical_number(token) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [("", None), ("0", {"thinkingBudget": 0}), ("-1", {"thinkingBudget": -1}), ("low", {"thinkingLevel": "low"})],
)
def test_thinking_setting_is_sent(monkeypatch, use_gemini, spec, auth, value, expected):
    seen = use_gemini(lambda _: gemini_reply(GOOD_ANSWER))
    monkeypatch.setenv("GEMINI_THINKING", value)
    get_settings.cache_clear()
    post_summary(spec, auth)
    config = json.loads(seen[0].content)["generationConfig"]
    assert config.get("thinkingConfig") == expected


def test_prompt_marks_few_shot_as_another_shop(use_gemini, spec, auth):
    seen = use_gemini(lambda _: gemini_reply(GOOD_ANSWER))
    post_summary(spec, auth)
    contents = json.loads(seen[0].content)["contents"]
    assert contents[0]["parts"][0]["text"].startswith("CONTOH")
    assert contents[-1]["parts"][0]["text"].startswith("DATA TOKO INI")


def _sequence(*replies: Handler) -> Handler:
    """Answer the n-th Gemini call with the n-th handler (the last one repeats)."""
    calls = iter(range(10_000))

    def handler(request: httpx.Request) -> httpx.Response:
        return replies[min(next(calls), len(replies) - 1)](request)

    return handler


@pytest.mark.parametrize(
    "first",
    [
        lambda _: gemini_reply({**GOOD_ANSWER, "summary": GOOD_ANSWER["summary"] + " Omzet naik 25%."}),
        _raise(httpx.ReadTimeout("slow")),
        lambda _: httpx.Response(500, json={"error": {"status": "INTERNAL"}}),
    ],
    ids=["rejected", "timeout", "server-500"],
)
def test_failed_attempt_is_retried(use_gemini, spec, auth, first):
    seen = use_gemini(_sequence(first, lambda _: gemini_reply(GOOD_ANSWER)))
    body = post_summary(spec, auth)
    assert (body["source"], body["fallback_reason"]) == ("gemini", None)
    assert body["summary"] == GOOD_ANSWER["summary"]
    assert len(seen) == 2


def test_template_after_all_attempts_fail(use_gemini, spec, auth):
    bad = {**GOOD_ANSWER, "summary": GOOD_ANSWER["summary"] + " Omzet naik 25%."}
    seen = use_gemini(lambda _: gemini_reply(bad))
    body = post_summary(spec, auth)
    assert (body["source"], body["fallback_reason"]) == ("template", "GEMINI_OUTPUT_REJECTED")
    assert len(seen) == 3


def test_quota_error_is_not_retried(use_gemini, spec, auth):
    seen = use_gemini(lambda _: httpx.Response(429, json={"error": {"status": "RESOURCE_EXHAUSTED"}}))
    body = post_summary(spec, auth)
    assert body["fallback_reason"] == "GEMINI_QUOTA_EXCEEDED"
    assert len(seen) == 1


def test_attempts_follow_settings(monkeypatch, use_gemini, spec, auth):
    seen = use_gemini(lambda _: httpx.Response(500, json={"error": {"status": "INTERNAL"}}))
    monkeypatch.setenv("GEMINI_MAX_ATTEMPTS", "1")
    get_settings.cache_clear()
    post_summary(spec, auth)
    assert len(seen) == 1


def test_no_new_attempt_without_time_budget(monkeypatch, use_gemini, spec, auth):
    seen = use_gemini(lambda _: httpx.Response(500, json={"error": {"status": "INTERNAL"}}))
    monkeypatch.setenv("GEMINI_TOTAL_BUDGET_SECONDS", "1")
    get_settings.cache_clear()
    body = post_summary(spec, auth)
    assert body["source"] == "template"
    assert len(seen) == 1
