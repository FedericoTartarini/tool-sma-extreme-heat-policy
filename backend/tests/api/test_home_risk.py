from __future__ import annotations

from datetime import date

import pytest
from fastapi.testclient import TestClient

from sma_extreme_heat_backend.api.routes import get_risk_service
from sma_extreme_heat_backend.core.config import get_settings
from sma_extreme_heat_backend.core.errors import ModelInputUnavailableError, WeatherProviderError
from sma_extreme_heat_backend.main import create_app
from sma_extreme_heat_backend.schemas.home import (
    DailyWeatherSummary,
    ForecastHeatRisk,
    ForecastInputs,
    ForecastPoint,
    LocationSummary,
    RequestSummary,
    RiskRequest,
    RiskResponse,
)

VALID_PROFILES = ("ADULT", "UNDER_10", "AGE_10_13", "AGE_14_17")
VALID_SPORTS = ("SOCCER", "CROQUET")


class SuccessfulRiskService:
    """Route test double that returns a valid forecast-centric response."""

    async def calculate_home_risk(self, payload: RiskRequest) -> RiskResponse:
        """Return a stable response for API contract assertions."""

        assert payload.sport in VALID_SPORTS
        assert payload.latitude == -33.847
        assert payload.longitude == 151.067
        assert payload.profile in VALID_PROFILES
        return RiskResponse(
            request=RequestSummary(
                sport=payload.sport,
                profile=payload.profile,
                location=LocationSummary(
                    latitude=-33.847,
                    longitude=151.067,
                    timezone="Australia/Sydney",
                ),
            ),
            forecast=[
                ForecastPoint(
                    time_utc="2026-03-09T00:00:00Z",
                    time_local="2026-03-09T11:00:00+11:00",
                    inputs=ForecastInputs(
                        tdb=31.0,
                        tr=37.25,
                        rh=62.0,
                        v_z1=1.5,
                        sol_radiation_dir=525.0,
                    ),
                    heat_risk=ForecastHeatRisk(
                        risk_level_interpolated=1.2,
                        t_medium=34.5,
                        t_high=37.1,
                        t_extreme=39.2,
                        recommendation="Increase hydration & modify clothing",
                    ),
                ),
                ForecastPoint(
                    time_utc="2026-03-09T01:00:00Z",
                    time_local="2026-03-09T12:00:00+11:00",
                    inputs=ForecastInputs(
                        tdb=32.0,
                        tr=38.1,
                        rh=61.0,
                        v_z1=1.6,
                        sol_radiation_dir=555.0,
                    ),
                    heat_risk=ForecastHeatRisk(
                        risk_level_interpolated=1.4,
                        t_medium=34.5,
                        t_high=37.1,
                        t_extreme=39.2,
                        recommendation="Increase hydration & modify clothing",
                    ),
                ),
            ],
            daily_weather=[
                DailyWeatherSummary(
                    date=date(2026, 3, 9),
                    sunrise_local="06:30",
                    sunset_local="19:45",
                    uv_index_max=8.2,
                    precip_prob_max_pct=55.0,
                    cumulative_rainfall_mm=3.2,
                    max_temp_c=31.0,
                    min_temp_c=18.0,
                    max_temp_time_local="14:00",
                    min_temp_time_local="08:00",
                    humidity_at_max_pct=22.0,
                    humidity_at_min_pct=49.0,
                    uv_index_max_time_local="13:00",
                    cloud_cover_at_max_pct=45.0,
                    cloud_cover_at_min_pct=90.0,
                    wind_at_max_ms=3.4,
                    wind_at_min_ms=0.7,
                    wind_category_at_max="moderate",
                    wind_category_at_min="light",
                ),
            ],
        )


class FailingRiskService:
    """Route test double that simulates upstream weather failure."""

    async def calculate_home_risk(self, payload: RiskRequest) -> RiskResponse:
        """Match the route dependency contract while raising an upstream error."""

        raise WeatherProviderError()


class MissingInputRiskService:
    """Route test double that simulates missing current inputs."""

    async def calculate_home_risk(self, payload: RiskRequest) -> RiskResponse:
        """Raise the same 422 the real service would return."""

        raise ModelInputUnavailableError(
            unknown_inputs=["v_z1"],
            available_inputs={
                "tdb": 30.0,
                "tr": 35.0,
                "rh": 60.0,
                "v_z1": None,
                "sol_radiation_dir": 525.0,
            },
        )


@pytest.mark.parametrize("sport", VALID_SPORTS)
@pytest.mark.parametrize("profile", VALID_PROFILES)
def test_post_home_risk_success_returns_forecast_centric_contract(
    profile: str,
    sport: str,
) -> None:
    """The route should serialize the new forecast-centric response contract."""

    app = create_app()
    app.dependency_overrides[get_risk_service] = lambda: SuccessfulRiskService()

    payload = {
        "sport": sport,
        "latitude": -33.847,
        "longitude": 151.067,
        "profile": profile,
    }

    with TestClient(app) as client:
        response = client.post("/home/risk", json=payload)

    assert response.status_code == 200
    assert response.json() == {
        "request": {
            "sport": sport,
            "profile": profile,
            "location": {
                "latitude": -33.847,
                "longitude": 151.067,
                "timezone": "Australia/Sydney",
            },
        },
        "forecast": [
            {
                "time_utc": "2026-03-09T00:00:00Z",
                "time_local": "2026-03-09T11:00:00+11:00",
                "inputs": {
                    "tdb": 31.0,
                    "tr": 37.25,
                    "rh": 62.0,
                    "v_z1": 1.5,
                    "sol_radiation_dir": 525.0,
                },
                "heat_risk": {
                    "risk_level_interpolated": 1.2,
                    "t_medium": 34.5,
                    "t_high": 37.1,
                    "t_extreme": 39.2,
                    "recommendation": "Increase hydration & modify clothing",
                },
            },
            {
                "time_utc": "2026-03-09T01:00:00Z",
                "time_local": "2026-03-09T12:00:00+11:00",
                "inputs": {
                    "tdb": 32.0,
                    "tr": 38.1,
                    "rh": 61.0,
                    "v_z1": 1.6,
                    "sol_radiation_dir": 555.0,
                },
                "heat_risk": {
                    "risk_level_interpolated": 1.4,
                    "t_medium": 34.5,
                    "t_high": 37.1,
                    "t_extreme": 39.2,
                    "recommendation": "Increase hydration & modify clothing",
                },
            },
        ],
        "daily_weather": [
            {
                "date": "2026-03-09",
                "sunrise_local": "06:30",
                "sunset_local": "19:45",
                "uv_index_max": 8.2,
                "precip_prob_max_pct": 55.0,
                "cumulative_rainfall_mm": 3.2,
                "max_temp_c": 31.0,
                "min_temp_c": 18.0,
                "max_temp_time_local": "14:00",
                "min_temp_time_local": "08:00",
                "humidity_at_max_pct": 22.0,
                "humidity_at_min_pct": 49.0,
                "uv_index_max_time_local": "13:00",
                "cloud_cover_at_max_pct": 45.0,
                "cloud_cover_at_min_pct": 90.0,
                "wind_at_max_ms": 3.4,
                "wind_at_min_ms": 0.7,
                "wind_category_at_max": "moderate",
                "wind_category_at_min": "light",
            },
        ],
    }


@pytest.mark.parametrize("score", [0.8, 4.9, 5.0])
def test_forecast_heat_risk_accepts_finite_model_scores(score: float) -> None:
    """The public schema should continue accepting finite model scores."""

    heat_risk = ForecastHeatRisk(
        risk_level_interpolated=score,
        t_medium=34.5,
        t_high=37.1,
        t_extreme=39.2,
        recommendation="Increase hydration & modify clothing",
    )

    assert heat_risk.risk_level_interpolated == score


def test_options_home_risk_allows_firebase_preview_origin_via_regex(monkeypatch) -> None:
    """CORS regex settings should allow Firebase Hosting preview channel origins."""

    monkeypatch.setenv("CORS_ORIGINS", '["https://sports-heat-tool.sydney.edu.au"]')
    monkeypatch.setenv(
        "CORS_ORIGIN_REGEX",
        r"^https://sma-extreme-heat-policy--[a-z0-9-]+-[a-z0-9]{8}\.web\.app$",
    )
    get_settings.cache_clear()

    app = create_app()

    try:
        with TestClient(app) as client:
            response = client.options(
                "/home/risk",
                headers={
                    "Origin": "https://sma-extreme-heat-policy--pr133-f0xuo2sw.web.app",
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "content-type",
                },
            )
    finally:
        get_settings.cache_clear()

    assert response.status_code == 200
    assert (
        response.headers["access-control-allow-origin"]
        == "https://sma-extreme-heat-policy--pr133-f0xuo2sw.web.app"
    )


@pytest.mark.parametrize(
    "origin",
    [
        "https://evil--pr133-f0xuo2sw.web.app",
        "https://sma-extreme-heat-policy--pr133-f0xuo2sw.web.app.evil.com",
        "http://sma-extreme-heat-policy--pr133-f0xuo2sw.web.app",
    ],
)
def test_options_home_risk_rejects_lookalike_origin_via_regex(monkeypatch, origin: str) -> None:
    """CORS regex settings should reject origins outside the Firebase preview pattern."""

    monkeypatch.setenv("CORS_ORIGINS", '["https://sports-heat-tool.sydney.edu.au"]')
    monkeypatch.setenv(
        "CORS_ORIGIN_REGEX",
        r"^https://sma-extreme-heat-policy--[a-z0-9-]+-[a-z0-9]{8}\.web\.app$",
    )
    get_settings.cache_clear()

    app = create_app()

    try:
        with TestClient(app) as client:
            response = client.options(
                "/home/risk",
                headers={
                    "Origin": origin,
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "content-type",
                },
            )
    finally:
        get_settings.cache_clear()

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_post_home_risk_missing_latitude_returns_422() -> None:
    """FastAPI should reject requests missing required coordinates."""

    app = create_app()

    with TestClient(app) as client:
        response = client.post(
            "/home/risk",
            json={
                "sport": "SOCCER",
                "longitude": 151.067,
                "profile": "ADULT",
            },
        )

    assert response.status_code == 422


def test_post_home_risk_invalid_longitude_returns_422() -> None:
    """FastAPI should reject invalid longitude values."""

    app = create_app()

    with TestClient(app) as client:
        response = client.post(
            "/home/risk",
            json={
                "sport": "SOCCER",
                "latitude": -33.847,
                "longitude": 181.0,
                "profile": "ADULT",
            },
        )

    assert response.status_code == 422


def test_post_home_risk_invalid_sport_contract_returns_422() -> None:
    """The request schema should require the official pythermalcomfort sport name."""

    app = create_app()

    with TestClient(app) as client:
        response = client.post(
            "/home/risk",
            json={
                "sport": "soccer",
                "latitude": -33.847,
                "longitude": 151.067,
                "profile": "ADULT",
            },
        )

    assert response.status_code == 422


def test_post_home_risk_missing_profile_returns_422() -> None:
    """FastAPI should reject requests that omit the required audience profile."""

    app = create_app()

    with TestClient(app) as client:
        response = client.post(
            "/home/risk",
            json={
                "sport": "SOCCER",
                "latitude": -33.847,
                "longitude": 151.067,
            },
        )

    assert response.status_code == 422


def test_post_home_risk_invalid_profile_returns_422() -> None:
    """The request schema should restrict profile values to the public enum."""

    app = create_app()

    with TestClient(app) as client:
        response = client.post(
            "/home/risk",
            json={
                "sport": "SOCCER",
                "latitude": -33.847,
                "longitude": 151.067,
                "profile": "KIDS",
            },
        )

    assert response.status_code == 422


def test_post_home_risk_weather_upstream_error_returns_502() -> None:
    """Weather provider failures should still map to 502 responses."""

    app = create_app()
    app.dependency_overrides[get_risk_service] = lambda: FailingRiskService()

    with TestClient(app) as client:
        response = client.post(
            "/home/risk",
            json={
                "sport": "SOCCER",
                "latitude": -33.847,
                "longitude": 151.067,
                "profile": "ADULT",
            },
        )

    assert response.status_code == 502
    assert response.json() == {
        "detail": "Weather provider unavailable",
        "error_code": "weather_provider_unavailable",
    }


def test_post_home_risk_missing_wind_returns_422_unknown_inputs() -> None:
    """Current-point missing inputs should surface the public field names."""

    app = create_app()
    app.dependency_overrides[get_risk_service] = lambda: MissingInputRiskService()

    with TestClient(app) as client:
        response = client.post(
            "/home/risk",
            json={
                "sport": "SOCCER",
                "latitude": -33.847,
                "longitude": 151.067,
                "profile": "ADULT",
            },
        )

    assert response.status_code == 422
    assert response.headers["content-type"] == "application/json"
    assert response.json() == {
        "detail": {
            "message": "Required model inputs are missing or uncertain",
            "unknown_inputs": ["v_z1"],
            "available_inputs": {
                "tdb": 30.0,
                "tr": 35.0,
                "rh": 60.0,
                "v_z1": None,
                "sol_radiation_dir": 525.0,
            },
        },
    }
