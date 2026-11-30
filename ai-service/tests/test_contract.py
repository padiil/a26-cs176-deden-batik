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
        out.append({"month": f"{idx // 12:04d}-{idx % 12 + 1:02d}", "quantity": q})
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
    assert [p["month"] for p in by_id["ondel"]["forecast"]] == ["2024-07", "2024-08", "2024-09"]
    for p in by_id["ondel"]["forecast"]:
        assert 0 <= p["lower"] <= p["value"] <= p["upper"]
    assert by_id["merak"]["status"] == "insufficient_data"
    assert by_id["merak"]["forecast"] == []


def test_forecast_crosses_year_boundary(client, spec, auth):
    req = {"horizon": 2, "series": [{"series_id": "total", "history": history(2025, 7, [5, 6, 7, 8, 9, 10])}]}
    res = client.post("/forecast", json=req, headers=auth)
    assert res.status_code == 200
    assert [p["month"] for p in res.json()["results"][0]["forecast"]] == ["2026-01", "2026-02"]


def test_leading_zero_months_do_not_count_as_history(client, auth):
    req = {"horizon": 1, "series": [{"series_id": "merak", "history": history(2026, 1, [0, 0, 0, 3, 4, 5])}]}
    res = client.post("/forecast", json=req, headers=auth)
    result = res.json()["results"][0]
    assert result["status"] == "insufficient_data"
    assert result["months_available"] == 3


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


def test_gap_in_months_is_rejected(client, spec, auth):
    req = {
        "horizon": 1,
        "series": [{"series_id": "ondel", "history": [{"month": "2024-01", "quantity": 1}, {"month": "2024-03", "quantity": 1}]}],
    }
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "series[0].history", "2024-02 hilang")


def test_duplicate_series_id_is_rejected(client, spec, auth):
    req = example(spec, "/forecast")
    req["series"][1]["series_id"] = "ondel"
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "", "duplikat: ondel")


def test_negative_quantity_and_bad_month_are_rejected(client, spec, auth):
    req = {"horizon": 1, "series": [{"series_id": "ondel", "history": [{"month": "2024-13", "quantity": -1}]}]}
    res = client.post("/forecast", json=req, headers=auth)
    _assert_validation_error(spec, res, "/forecast", "history[0].quantity", "Minimal 0")
    _assert_validation_error(spec, res, "/forecast", "history[0].month", "Format tidak valid")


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
    text = client.post("/summary", json=req, headers=auth).json()["summary"]
    allowed = {str(n) for n in re.findall(r"\d+", str(req))}
    allowed |= {"16", "8", "71", "0"}  # percent renderings of share 0.168 / 0.71 -> "16,8%", "71,0%"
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
