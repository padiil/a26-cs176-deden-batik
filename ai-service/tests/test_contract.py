"""Contract tests: every response must validate against docs/api/ai-service.openapi.yaml."""

import copy

import jsonschema
import pytest
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012


def _escape(part: str) -> str:
    return part.replace("~", "~0").replace("/", "~1")


def assert_matches_spec(spec: dict, path: str, method: str, status: int, body: object) -> None:
    response = spec["paths"][path][method]["responses"][str(status)]
    if "$ref" in response:  # e.g. '#/components/responses/InvalidApiKey'
        base = response["$ref"]
    else:
        base = "/".join(["#", "paths", _escape(path), method, "responses", str(status)])
    pointer = f"{base}/content/{_escape('application/json')}/schema"
    registry = Registry().with_resource("urn:spec", Resource(contents=spec, specification=DRAFT202012))
    validator = jsonschema.Draft202012Validator({"$ref": "urn:spec" + pointer}, registry=registry)
    errors = [f"{list(e.absolute_path)}: {e.message}" for e in validator.iter_errors(body)]
    assert not errors, errors


def example(spec: dict, path: str) -> dict:
    return copy.deepcopy(spec["paths"][path]["post"]["requestBody"]["content"]["application/json"]["example"])


def history(start_year: int, start_month: int, quantities: list[int]) -> list[dict]:
    out = []
    for i, q in enumerate(quantities):
        idx = start_year * 12 + start_month - 1 + i
        out.append({"period": f"{idx // 12:04d}-{idx % 12 + 1:02d}", "quantity": q})
    return out


def weekly_history(start: str, quantities: list[int]) -> list[dict]:
    """start = ISO week such as '2026-W24'; consecutive weeks from there."""
    from datetime import date, timedelta

    year, week = start.split("-W")
    monday = date.fromisocalendar(int(year), int(week), 1)
    out = []
    for i, q in enumerate(quantities):
        iso = (monday + timedelta(weeks=i)).isocalendar()
        out.append({"period": f"{iso.year:04d}-W{iso.week:02d}", "quantity": q})
    return out


# ---------- /health ----------


def test_health_is_public_and_matches_contract(client, spec):
    res = client.get("/health")
    assert res.status_code == 200
    assert_matches_spec(spec, "/health", "get", 200, res.json())
    assert res.json()["gemini_configured"] is False


# ---------- auth ----------


@pytest.mark.parametrize("headers", [{}, {"X-API-Key": "wrong"}])
@pytest.mark.parametrize("path", ["/forecast", "/summary"])
def test_protected_endpoints_reject_missing_or_wrong_key(client, spec, path, headers):
    res = client.post(path, json=example(spec, path), headers=headers)
    assert res.status_code == 401
    assert_matches_spec(spec, path, "post", 401, res.json())
    assert res.json()["error"]["code"] == "INVALID_API_KEY"


def test_unconfigured_key_fails_closed(client, spec, monkeypatch):
    monkeypatch.setenv("AI_SERVICE_KEY", "")
    from app.config import get_settings

    get_settings.cache_clear()
    res = client.post("/forecast", json=example(spec, "/forecast"), headers={"X-API-Key": ""})
    assert res.status_code == 401
    get_settings.cache_clear()


# ---------- /forecast ----------


def test_forecast_spec_example(client, spec, auth):
    res = client.post("/forecast", json=example(spec, "/forecast"), headers=auth)
    assert res.status_code == 200
    body = res.json()
    assert_matches_spec(spec, "/forecast", "post", 200, body)

    by_id = {r["series_id"]: r for r in body["results"]}
    assert by_id["ondel"]["status"] == "ok"
    assert body["granularity"] == "month"
    assert [p["period"] for p in by_id["ondel"]["forecast"]] == ["2024-07", "2024-08", "2024-09"]
    for p in by_id["ondel"]["forecast"]:
        assert 0 <= p["lower"] <= p["value"] <= p["upper"]
    assert by_id["merak"]["status"] == "insufficient_data"
    assert by_id["merak"]["forecast"] == []


def test_forecast_crosses_year_boundary(client, spec, auth):
    req = {
        "granularity": "month",
        "horizon": 2,
        "series": [{"series_id": "total", "history": history(2025, 7, [5, 6, 7, 8, 9, 10])}],
    }
    res = client.post("/forecast", json=req, headers=auth)
    assert res.status_code == 200
    assert [p["period"] for p in res.json()["results"][0]["forecast"]] == ["2026-01", "2026-02"]


def test_leading_zero_months_do_not_count_as_history(client, auth):
    req = {
        "granularity": "month",
        "horizon": 1,
        "series": [{"series_id": "merak", "history": history(2026, 1, [0, 0, 0, 3, 4, 5])}],
    }
    res = client.post("/forecast", json=req, headers=auth)
    result = res.json()["results"][0]
    assert result["status"] == "insufficient_data"
    assert result["points_available"] == 3
    assert result["min_points_required"] == 6


# ---------- /forecast weekly ----------


def test_weekly_forecast_matches_contract_and_crosses_week_53(client, spec, auth):
    # 2026 has an ISO week 53 (28 Dec 2026 - 3 Jan 2027); the next week is 2027-W01.
    req = {
        "granularity": "week",
        "horizon": 4,
        "series": [{"series_id": "total", "history": weekly_history("2026-W40", [5] * 12)}],
    }
    res = client.post("/forecast", json=req, headers=auth)
    assert res.status_code == 200
    body = res.json()
    assert_matches_spec(spec, "/forecast", "post", 200, body)
    result = body["results"][0]
    assert body["granularity"] == "week"
    assert result["status"] == "ok"
    assert result["min_points_required"] == 12
    assert [p["period"] for p in result["forecast"]] == ["2026-W52", "2026-W53", "2027-W01", "2027-W02"]


def test_weekly_needs_twelve_weeks(client, spec, auth):
    # Real data today: one week of notes (8-12 June 2026 = 2026-W24).
    req = {"granularity": "week", "horizon": 1, "series": [{"series_id": "total", "history": weekly_history("2026-W24", [1196])}]}
    res = client.post("/forecast", json=req, headers=auth)
    result = res.json()["results"][0]
    assert result["status"] == "insufficient_data"
    assert result["points_available"] == 1
    assert result["min_points_required"] == 12


def test_weekly_horizon_above_four_is_rejected(client, spec, auth):
    req = {"granularity": "week", "horizon": 5, "series": [{"series_id": "total", "history": weekly_history("2026-W24", [1])}]}
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "horizon", "")


def test_weekly_gap_is_rejected(client, spec, auth):
    req = {
        "granularity": "week",
        "horizon": 1,
        "series": [{"series_id": "total", "history": [{"period": "2026-W52", "quantity": 1}, {"period": "2027-W01", "quantity": 1}]}],
    }
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "series[0].history", "2026-W53 hilang")


def test_week_53_must_exist(client, spec, auth):
    req = {"granularity": "week", "horizon": 1, "series": [{"series_id": "total", "history": [{"period": "2027-W53", "quantity": 1}]}]}
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "period", "2027-W53 tidak ada")


def test_period_format_must_match_granularity(client, spec, auth):
    req = example(spec, "/forecast")
    req["granularity"] = "week"
    req["horizon"] = 1
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "series", "YYYY-Www")


def test_mixed_periods_are_rejected(client, spec, auth):
    req = {
        "granularity": "month",
        "horizon": 1,
        "series": [{"series_id": "total", "history": [{"period": "2026-05", "quantity": 1}, {"period": "2026-W24", "quantity": 1}]}],
    }
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "series[0].history", "satu jenis")


def _assert_validation_error(spec, res, path, field_fragment, message_fragment):
    assert res.status_code == 422
    body = res.json()
    assert_matches_spec(spec, path, "post", 422, body)
    assert body["error"]["code"] == "VALIDATION_ERROR"
    hits = [d for d in body["error"]["details"] if field_fragment in d["field"] and message_fragment in d["message"]]
    assert hits, body["error"]["details"]


def test_horizon_above_three_is_rejected(client, spec, auth):
    req = example(spec, "/forecast")
    req["horizon"] = 4
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "horizon", "Horizon prediksi maksimal 3 bulan.")


def test_missing_granularity_is_rejected(client, spec, auth):
    req = example(spec, "/forecast")
    del req["granularity"]
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "granularity", "Wajib diisi.")


def test_gap_in_months_is_rejected(client, spec, auth):
    req = {
        "horizon": 1,
        "granularity": "month",
        "series": [{"series_id": "ondel", "history": [{"period": "2024-01", "quantity": 1}, {"period": "2024-03", "quantity": 1}]}],
    }
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "series[0].history", "2024-02 hilang")


def test_duplicate_series_id_is_rejected(client, spec, auth):
    req = example(spec, "/forecast")
    req["series"][1]["series_id"] = "ondel"
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "", "duplikat: ondel")


def test_negative_quantity_and_bad_period_are_rejected(client, spec, auth):
    req = {"granularity": "month", "horizon": 1, "series": [{"series_id": "ondel", "history": [{"period": "2024-13", "quantity": -1}]}]}
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "history[0].quantity", "Minimal 0")
    _assert_validation_error(spec, res, "/forecast", "history[0].period", "Format tidak valid")


def test_malformed_json_returns_envelope(client, spec, auth):
    res = client.post("/forecast", content=b"{not json", headers={**auth, "Content-Type": "application/json"})
    assert res.status_code == 422
    assert res.json()["success"] is False


# ---------- /summary ----------


def test_summary_spec_example(client, spec, auth):
    res = client.post("/summary", json=example(spec, "/summary"), headers=auth)
    assert res.status_code == 200
    body = res.json()
    assert_matches_spec(spec, "/summary", "post", 200, body)
    assert body["source"] == "template"
    assert body["directions"] == [{"series_id": "ondel", "direction": "turun"}]
    assert "Ondel" in body["summary"]
    assert "Juli 2026" in body["summary"]
    assert "dummy" not in body["summary"]
    # Rule-based recommendations, in rule order: season within 3 months of June (Tahun ajaran
    # baru, July), Ondel is "turun", Jakarta has 71% (>= 50%).
    assert body["recommendations"] == [
        "Menjelang Tahun ajaran baru (mulai 1 Juli), siapkan stok Ondel lebih awal.",
        "Permintaan Ondel diperkirakan turun (240–380 potong). Tahan produksi baru dan habiskan stok yang ada dulu.",
        "Sebagian besar pesanan dari Jakarta (71,0%). Prioritaskan promosi dan pengiriman ke Jakarta.",
    ]


def test_summary_weekly_forecast_label(client, spec, auth):
    req = example(spec, "/summary")
    fact = req["facts"]["forecasts"][0]
    fact.update(granularity="week", next_period="2026-W27", value=400, lower=300, upper=500)
    body = client.post("/summary", json=req, headers=auth).json()
    assert "minggu 29 Juni 2026" in body["summary"]
    assert body["recommendations"][1].startswith("Siapkan stok Ondel")


def test_recommendations_without_forecast_ask_for_regular_notes(client, spec, auth):
    req = example(spec, "/summary")
    req["facts"]["forecasts"] = []
    req["facts"]["top_cities"][0]["share"] = 0.4
    body = client.post("/summary", json=req, headers=auth).json()
    assert body["recommendations"] == [
        "Menjelang Tahun ajaran baru (mulai 1 Juli), siapkan stok Ondel lebih awal.",
        "Catat setiap pesanan di aplikasi secara rutin supaya prediksi bisa dibuat.",
    ]


@pytest.mark.parametrize(
    ("period", "expected"),
    [
        # Single-day event: Hari Batik Nasional (2 Oct) is the first season after August.
        ({"from": "2026-08-01", "to": "2026-08-31", "label": "Agustus 2026"}, "Menjelang Hari Batik Nasional (2 Oktober)"),
        # Nothing in the calendar starts between 31 Jan and 30 Apr.
        ({"from": "2026-01-01", "to": "2026-01-31", "label": "Januari 2026"}, None),
        # A season already running when the period ends is not "ahead".
        ({"from": "2026-07-01", "to": "2026-07-31", "label": "Juli 2026"}, "Menjelang Hari Batik Nasional"),
    ],
)
def test_seasonal_recommendation_looks_three_months_ahead(client, auth, spec, period, expected):
    req = example(spec, "/summary")
    req["period"] = period
    recs = client.post("/summary", json=req, headers=auth).json()["recommendations"]
    if expected is None:
        assert not any(r.startswith("Menjelang") for r in recs)
    else:
        assert recs[0].startswith(expected)


@pytest.mark.parametrize(
    ("last_actual", "value", "expected"),
    [(100, 106, "naik"), (100, 105, "stabil"), (100, 95, "stabil"), (100, 94, "turun"), (0, 0, "stabil"), (0, 1, "naik")],
)
def test_direction_rule(client, spec, auth, last_actual, value, expected):
    req = example(spec, "/summary")
    fact = req["facts"]["forecasts"][0]
    fact.update(last_actual_quantity=last_actual, value=value, lower=0, upper=max(value, 1))
    res = client.post("/summary", json=req, headers=auth)
    assert res.json()["directions"][0]["direction"] == expected


def test_summary_mentions_dummy_data(client, spec, auth):
    req = example(spec, "/summary")
    req["facts"]["data_source"] = "mixed"
    res = client.post("/summary", json=req, headers=auth)
    assert "dummy" in res.json()["summary"]


def test_summary_numbers_come_from_facts(client, spec, auth):
    """The template must not invent numbers: every number in the text exists in the request."""
    import re

    req = example(spec, "/summary")
    body = client.post("/summary", json=req, headers=auth).json()
    text = " ".join([body["summary"], *body["recommendations"]])
    allowed = {str(n) for n in re.findall(r"\d+", str(req))}
    allowed |= {"16", "8", "71", "0"}  # percent renderings of share 0.168 / 0.71 -> "16,8%", "71,0%"
    allowed |= {"1"}  # seasonal calendar date: "Tahun ajaran baru (mulai 1 Juli)"
    numbers = set(re.findall(r"\d+", text))
    assert numbers <= allowed, numbers - allowed


def test_summary_rejects_unknown_fields(client, spec, auth):
    req = example(spec, "/summary")
    req["facts"]["omzet"] = 1_000_000
    res = client.post("/summary", json=req, headers=auth)
    _assert_validation_error(spec, res, "/summary", "facts.omzet", "")


def test_unknown_route_returns_envelope(client):
    res = client.get("/nope")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "NOT_FOUND"
