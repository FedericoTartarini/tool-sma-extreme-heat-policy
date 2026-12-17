from __future__ import annotations

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import httpx
import pytest

from sma_extreme_heat_backend.clients.open_meteo import OpenMeteoClient
from sma_extreme_heat_backend.core.errors import WeatherProviderError


def _hourly_time_strings(times: list[datetime], *, timezone_name: str = "UTC") -> list[str]:
    """Render timestamps using the provider timezone contract."""

    provider_time_zone = ZoneInfo(timezone_name)
    normalized: list[str] = []
    for ts in times:
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=UTC)
        else:
            ts = ts.astimezone(UTC)
        normalized.append(ts.astimezone(provider_time_zone).strftime("%Y-%m-%dT%H:%M"))
    return normalized


def _hourly_payload(
    *,
    times: list[datetime],
    tdb: list[float | None],
    rh: list[float | None],
    wind: list[float | None],
    radiation: list[float | None],
    uv: list[float | None] | None = None,
    cloud: list[float | int | str | None] | None = None,
    timezone_name: str = "UTC",
    units_override: dict[str, str] | None = None,
) -> dict:
    """Build a minimal Open-Meteo hourly payload for tests."""

    units = {
        "temperature_2m": "°C",
        "relative_humidity_2m": "%",
        "wind_speed_10m": "m/s",
        "direct_normal_irradiance": "W/m²",
        "uv_index": "",
        "cloud_cover": "%",
    }
    if units_override:
        units.update(units_override)

    provider_time_zone = ZoneInfo(timezone_name)
    daily_dates = sorted(
        {
            (ts.replace(tzinfo=UTC) if ts.tzinfo is None else ts.astimezone(UTC))
            .astimezone(provider_time_zone)
            .strftime("%Y-%m-%d")
            for ts in times
        }
    )
    daily_count = len(daily_dates)
    daily = {
        "daily_units": {
            "precipitation_probability_max": "%",
            "precipitation_sum": "mm",
        },
        "daily": {
            "time": daily_dates,
            "sunrise": [f"{date}T06:30" for date in daily_dates],
            "sunset": [f"{date}T19:45" for date in daily_dates],
            "precipitation_probability_max": [80.0] * daily_count,
            "precipitation_sum": [2.5] * daily_count,
        },
    }
    return {
        "timezone": timezone_name,
        "hourly_units": units,
        "hourly": {
            "time": _hourly_time_strings(times, timezone_name=timezone_name),
            "temperature_2m": tdb,
            "relative_humidity_2m": rh,
            "wind_speed_10m": wind,
            "direct_normal_irradiance": radiation,
            "uv_index": uv if uv is not None else [0.0] * len(times),
            "cloud_cover": cloud if cloud is not None else [0.0] * len(times),
        },
        **daily,
    }


def _build_client(handler) -> tuple[OpenMeteoClient, httpx.AsyncClient]:
    """Create an `OpenMeteoClient` backed by an HTTPX mock transport."""

    mock_client = httpx.AsyncClient(
        base_url="https://api.open-meteo.com/v1",
        transport=httpx.MockTransport(handler),
    )
    client = OpenMeteoClient(
        base_url="https://api.open-meteo.com/v1",
        timeout_seconds=10.0,
        client=mock_client,
        retry_backoff_seconds=(0.0,),
    )
    return client, mock_client


async def test_fetch_weather_forecast_retries_connect_error_then_returns_points() -> None:
    """Transient request failures should be retried before surfacing a provider error."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
    )
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise httpx.ConnectError("Open-Meteo connection failed", request=request)
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-33.847,
        longitude=151.067,
        timezone_name="UTC",
    )
    await mock_client.aclose()

    assert calls == 2
    assert [point.time_utc for point in weather.points] == [now]


async def test_fetch_weather_forecast_keeps_owned_client_open_after_request_error() -> None:
    """Owned clients should not be closed and rebuilt during request-error retries."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
    )
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise httpx.ConnectError("Open-Meteo connection failed", request=request)
        return httpx.Response(status_code=200, json=payload)

    owned_client = httpx.AsyncClient(
        base_url="https://api.open-meteo.com/v1",
        transport=httpx.MockTransport(handler),
    )
    client = OpenMeteoClient(
        base_url="https://api.open-meteo.com/v1",
        timeout_seconds=10.0,
        retry_backoff_seconds=(0.0,),
    )
    await client._client.aclose()
    client._client = owned_client

    try:
        weather = await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )

        assert calls == 2
        assert client._client is owned_client
        assert not owned_client.is_closed
        assert [point.time_utc for point in weather.points] == [now]
    finally:
        await client.aclose()

    assert owned_client.is_closed


async def test_fetch_weather_forecast_retries_http_500_then_returns_points() -> None:
    """Transient upstream server errors should be retried."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
    )
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            return httpx.Response(status_code=500)
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-33.847,
        longitude=151.067,
        timezone_name="UTC",
    )
    await mock_client.aclose()

    assert calls == 2
    assert [point.time_utc for point in weather.points] == [now]


async def test_fetch_weather_forecast_raises_after_retryable_http_429_attempts() -> None:
    """Retryable upstream statuses should eventually surface the stable provider error."""

    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(status_code=429)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    except WeatherProviderError as exc:
        assert exc.detail == "Weather provider unavailable"
    else:
        raise AssertionError("Expected WeatherProviderError after retryable 429 attempts")
    finally:
        await mock_client.aclose()

    assert calls == 2


async def test_fetch_weather_forecast_does_not_retry_http_400() -> None:
    """Non-retryable upstream client errors should fail after the first attempt."""

    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(status_code=400)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    except WeatherProviderError as exc:
        assert exc.detail == "Weather provider unavailable"
    else:
        raise AssertionError("Expected WeatherProviderError for non-retryable 400")
    finally:
        await mock_client.aclose()

    assert calls == 1


async def test_fetch_weather_forecast_returns_hourly_points_from_now_minus_1h() -> None:
    """The forecast should keep rows from now minus one hour onward."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[
            now - timedelta(hours=2),
            now,
            now + timedelta(hours=1),
            now + timedelta(hours=2),
        ],
        tdb=[19.0, 31.0, 33.0, 34.0],
        rh=[80.0, 62.0, 61.0, 60.0],
        wind=[0.9, 1.5, 1.1, 1.0],
        radiation=[0.0, 720.0, 760.0, 780.0],
        timezone_name="UTC",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["hourly"] == (
            "temperature_2m,relative_humidity_2m,wind_speed_10m,direct_normal_irradiance,uv_index,"
            "cloud_cover"
        )
        assert request.url.params["daily"] == (
            "sunrise,sunset,precipitation_probability_max,precipitation_sum"
        )
        assert request.url.params["wind_speed_unit"] == "ms"
        assert request.url.params["timezone"] == "UTC"
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-33.847,
        longitude=151.067,
        timezone_name="UTC",
    )
    await mock_client.aclose()

    assert [point.time_utc for point in weather.points] == [
        now,
        now + timedelta(hours=1),
        now + timedelta(hours=2),
    ]
    assert [point.tdb for point in weather.points] == [31.0, 33.0, 34.0]
    assert [point.rh for point in weather.points] == [62.0, 61.0, 60.0]
    assert [point.v_z1 for point in weather.points] == [1.5, 1.1, 1.0]
    assert [point.dni for point in weather.points] == [720.0, 760.0, 780.0]


@pytest.mark.parametrize(
    ("timezone_name", "utc_minute"),
    [
        ("Australia/Adelaide", 30),
        ("Australia/Eucla", 15),
        ("Asia/Kathmandu", 15),
    ],
)
async def test_fetch_weather_forecast_converts_local_hourly_times_back_to_utc(
    timezone_name: str,
    utc_minute: int,
) -> None:
    """Provider-local timestamps should normalize back to UTC instants."""

    now = datetime.now(tz=UTC).replace(minute=utc_minute, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now - timedelta(hours=2), now, now + timedelta(hours=1)],
        tdb=[19.0, 31.0, 33.0],
        rh=[80.0, 62.0, 61.0],
        wind=[0.9, 1.5, 1.1],
        radiation=[0.0, 720.0, 760.0],
        timezone_name=timezone_name,
    )

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["timezone"] == timezone_name
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-31.9523,
        longitude=115.8613,
        timezone_name=timezone_name,
    )
    await mock_client.aclose()

    assert [point.time_utc for point in weather.points] == [
        now,
        now + timedelta(hours=1),
    ]
    assert [point.time_utc.minute for point in weather.points] == [utc_minute, utc_minute]


async def test_fetch_weather_forecast_rejects_invalid_temperature_unit() -> None:
    """Unexpected temperature units should fail fast."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
        units_override={"temperature_2m": "°F"},
    )
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    except WeatherProviderError as exc:
        assert "temperature_2m" in str(exc.detail)
    else:
        raise AssertionError("Expected WeatherProviderError for invalid temperature unit")
    finally:
        await mock_client.aclose()

    assert calls == 1


async def test_fetch_weather_forecast_rejects_invalid_direct_normal_irradiance_unit() -> None:
    """Unexpected radiation units should fail fast."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
        units_override={"direct_normal_irradiance": "kW/m²"},
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    except WeatherProviderError as exc:
        assert "direct_normal_irradiance" in str(exc.detail)
    else:
        raise AssertionError("Expected WeatherProviderError for invalid radiation unit")
    finally:
        await mock_client.aclose()


async def test_fetch_weather_forecast_rejects_missing_timezone_metadata() -> None:
    """Responses without timezone metadata should be rejected."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
    )
    payload.pop("timezone")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    except WeatherProviderError as exc:
        assert exc.detail == "Weather provider response was missing timezone"
    else:
        raise AssertionError("Expected WeatherProviderError for missing timezone metadata")
    finally:
        await mock_client.aclose()


async def test_fetch_weather_forecast_rejects_invalid_timezone_metadata() -> None:
    """Invalid timezone names should be rejected."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
    )
    payload["timezone"] = "Mars/Olympus"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    except WeatherProviderError as exc:
        assert "invalid timezone" in str(exc.detail)
    else:
        raise AssertionError("Expected WeatherProviderError for invalid timezone metadata")
    finally:
        await mock_client.aclose()


async def test_fetch_weather_forecast_rejects_provider_timezone_mismatch() -> None:
    """Provider timezone metadata must match the explicitly requested timezone."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
        timezone_name="Australia/Perth",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="Australia/Sydney",
        )
    except WeatherProviderError as exc:
        assert (
            exc.detail == "Weather provider response timezone did not match the requested timezone"
        )
    else:
        raise AssertionError("Expected WeatherProviderError for timezone mismatch")
    finally:
        await mock_client.aclose()


async def test_fetch_weather_forecast_raises_when_no_hourly_record_after_now_minus_1h() -> None:
    """Responses outside the allowed forecast window should fail."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now - timedelta(hours=4), now - timedelta(hours=3)],
        tdb=[20.0, 21.0],
        rh=[70.0, 69.0],
        wind=[1.0, 1.2],
        radiation=[0.0, 0.0],
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    except WeatherProviderError as exc:
        assert exc.detail == "No hourly record after now-1h"
    else:
        raise AssertionError(
            "Expected WeatherProviderError when no hourly record matches now-1h rule"
        )
    finally:
        await mock_client.aclose()


async def test_fetch_weather_forecast_rejects_invalid_hourly_time_value() -> None:
    """Malformed hourly timestamps should fail validation."""

    payload = {
        "timezone": "UTC",
        "hourly_units": {
            "temperature_2m": "°C",
            "relative_humidity_2m": "%",
            "wind_speed_10m": "m/s",
            "direct_normal_irradiance": "W/m²",
        },
        "hourly": {
            "time": ["invalid-time"],
            "temperature_2m": [31.0],
            "relative_humidity_2m": [62.0],
            "wind_speed_10m": [1.5],
            "direct_normal_irradiance": [720.0],
        },
    }

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    except WeatherProviderError as exc:
        assert exc.detail == "Weather provider response contained invalid hourly.time values"
    else:
        raise AssertionError("Expected WeatherProviderError for invalid hourly.time values")
    finally:
        await mock_client.aclose()


async def test_fetch_weather_forecast_rejects_length_mismatch_for_direct_normal_irradiance() -> (
    None
):
    """Length mismatches between time and weather series should fail validation."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now, now + timedelta(hours=1)],
        tdb=[31.0, 32.0],
        rh=[62.0, 61.0],
        wind=[1.5, 1.1],
        radiation=[720.0],
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    except WeatherProviderError as exc:
        assert exc.detail == (
            "Weather provider response length mismatch for hourly.direct_normal_irradiance"
        )
    else:
        raise AssertionError("Expected WeatherProviderError for radiation length mismatch")
    finally:
        await mock_client.aclose()


async def test_fetch_weather_forecast_returns_untrimmed_local_calendar_hours() -> None:
    """Weather-detail hours keep the whole provider series, including hours before now-1h."""

    timezone_name = "Australia/Sydney"
    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    earlier = now - timedelta(hours=5)
    payload = _hourly_payload(
        times=[earlier, now],
        tdb=[12.0, 28.0],
        rh=[70.0, 30.0],
        wind=[2.0, 4.0],
        radiation=[0.0, 500.0],
        uv=[0.0, 6.0],
        timezone_name=timezone_name,
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-33.847,
        longitude=151.067,
        timezone_name=timezone_name,
    )
    await mock_client.aclose()

    assert [point.time_utc for point in weather.points] == [now]
    assert [hour.time_local for hour in weather.calendar_hours] == [earlier, now]
    assert all(hour.time_local.tzinfo == ZoneInfo(timezone_name) for hour in weather.calendar_hours)
    assert [hour.tdb for hour in weather.calendar_hours] == [12.0, 28.0]
    assert [hour.uv_index for hour in weather.calendar_hours] == [0.0, 6.0]


async def test_fetch_weather_forecast_clears_negative_calendar_hour_wind() -> None:
    """A negative wind outside the risk window is missing in weather details only."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    earlier = now - timedelta(hours=5)
    payload = _hourly_payload(
        times=[earlier, now],
        tdb=[12.0, 28.0],
        rh=[70.0, 30.0],
        wind=[-1.0, 4.0],
        radiation=[0.0, 500.0],
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-33.847,
        longitude=151.067,
        timezone_name="UTC",
    )
    await mock_client.aclose()

    assert [point.v_z1 for point in weather.points] == [4.0]
    assert [hour.v_z1 for hour in weather.calendar_hours] == [None, 4.0]


async def test_fetch_weather_forecast_returns_provider_daily_rows() -> None:
    """Daily rows should be parsed alongside hourly points."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
        uv=[7.5],
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-33.847,
        longitude=151.067,
        timezone_name="UTC",
    )
    await mock_client.aclose()

    assert len(weather.daily) == 1
    row = weather.daily[0]
    assert row.date_local == now.date()
    assert row.sunrise_local == "06:30"
    assert row.sunset_local == "19:45"
    assert row.precipitation_probability_max_pct == pytest.approx(80.0)
    assert row.precipitation_sum_mm == pytest.approx(2.5)


@pytest.mark.parametrize(
    ("mutate_payload", "expected_precip_prob", "expected_precip_sum", "expected_warning"),
    [
        pytest.param(
            lambda payload: payload["daily"].pop("precipitation_sum"),
            80.0,
            None,
            "daily.precipitation_sum series",
            id="series-missing",
        ),
        pytest.param(
            lambda payload: payload["daily"].__setitem__("precipitation_sum", [1.0, 2.0]),
            80.0,
            None,
            "daily.precipitation_sum series",
            id="series-misaligned",
        ),
        pytest.param(
            lambda payload: payload["daily_units"].__setitem__(
                "precipitation_probability_max", "index"
            ),
            None,
            2.5,
            "daily.precipitation_probability_max with unexpected unit",
            id="unit-changed",
        ),
        pytest.param(
            lambda payload: payload["daily_units"].__setitem__(
                "precipitation_probability_max", ["%"]
            ),
            None,
            2.5,
            "daily.precipitation_probability_max with unexpected unit",
            id="unit-list",
        ),
        pytest.param(
            lambda payload: payload["daily_units"].__setitem__("precipitation_sum", {"unit": "mm"}),
            80.0,
            None,
            "daily.precipitation_sum with unexpected unit",
            id="unit-object",
        ),
    ],
)
async def test_fetch_weather_forecast_clears_only_the_unusable_daily_series(
    caplog: pytest.LogCaptureFixture,
    mutate_payload,
    expected_precip_prob: float | None,
    expected_precip_sum: float | None,
    expected_warning: str,
) -> None:
    """An unusable daily series is logged and clears only its own field."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
    )
    mutate_payload(payload)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    with caplog.at_level("WARNING"):
        weather = await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    await mock_client.aclose()

    assert len(weather.points) == 1
    assert len(weather.daily) == 1
    row = weather.daily[0]
    assert row.sunrise_local == "06:30"
    assert row.sunset_local == "19:45"
    assert row.precipitation_probability_max_pct == expected_precip_prob
    assert row.precipitation_sum_mm == expected_precip_sum
    assert expected_warning in caplog.text


@pytest.mark.parametrize(
    "mutate_payload",
    [
        pytest.param(lambda payload: payload.pop("daily_units"), id="missing"),
        pytest.param(lambda payload: payload.__setitem__("daily_units", ["%"]), id="list"),
        pytest.param(lambda payload: payload.__setitem__("daily_units", "mm"), id="string"),
        pytest.param(lambda payload: payload.__setitem__("daily_units", None), id="null"),
    ],
)
async def test_fetch_weather_forecast_clears_precipitation_when_daily_units_are_unusable(
    caplog: pytest.LogCaptureFixture,
    mutate_payload,
) -> None:
    """A missing or non-object daily units block clears precipitation and keeps the forecast."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
    )
    mutate_payload(payload)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    with caplog.at_level("WARNING"):
        weather = await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    await mock_client.aclose()

    assert len(weather.points) == 1
    assert len(weather.daily) == 1
    row = weather.daily[0]
    assert row.sunrise_local == "06:30"
    assert row.sunset_local == "19:45"
    assert row.precipitation_probability_max_pct is None
    assert row.precipitation_sum_mm is None
    assert "daily_units that is missing or not an object" in caplog.text
    assert "daily.precipitation_probability_max with unexpected unit" in caplog.text
    assert "daily.precipitation_sum with unexpected unit" in caplog.text


async def test_fetch_weather_forecast_skips_only_the_daily_row_with_an_invalid_date(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A malformed daily date drops only that row; other days keep daylight and precipitation."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now, now + timedelta(days=1)],
        tdb=[31.0, 30.0],
        rh=[62.0, 60.0],
        wind=[1.5, 1.4],
        radiation=[720.0, 700.0],
    )
    payload["daily"]["time"][0] = "2026-13-40"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    with caplog.at_level("WARNING"):
        weather = await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    await mock_client.aclose()

    assert len(weather.points) == 2
    assert len(weather.daily) == 1
    row = weather.daily[0]
    assert row.date_local == (now + timedelta(days=1)).date()
    assert row.sunrise_local == "06:30"
    assert row.sunset_local == "19:45"
    assert row.precipitation_probability_max_pct == pytest.approx(80.0)
    assert row.precipitation_sum_mm == pytest.approx(2.5)
    assert "invalid date format for 2026-13-40" in caplog.text


@pytest.mark.parametrize(
    ("field_name", "expected_sunrise", "expected_sunset"),
    [
        pytest.param("sunrise", None, "19:45", id="sunrise-missing"),
        pytest.param("sunset", "06:30", None, id="sunset-missing"),
    ],
)
async def test_fetch_weather_forecast_clears_only_a_missing_daylight_series(
    caplog: pytest.LogCaptureFixture,
    field_name: str,
    expected_sunrise: str | None,
    expected_sunset: str | None,
) -> None:
    """A missing sunrise or sunset series clears only that daylight value."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
    )
    payload["daily"].pop(field_name)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    with caplog.at_level("WARNING"):
        weather = await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    await mock_client.aclose()

    assert len(weather.points) == 1
    assert len(weather.daily) == 1
    row = weather.daily[0]
    assert row.sunrise_local == expected_sunrise
    assert row.sunset_local == expected_sunset
    assert row.precipitation_probability_max_pct == pytest.approx(80.0)
    assert row.precipitation_sum_mm == pytest.approx(2.5)
    assert f"daily.{field_name} series" in caplog.text


async def test_fetch_weather_forecast_logs_missing_daily_block(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A missing daily block is logged and leaves hourly risk and hourly details intact."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
    )
    payload.pop("daily")
    payload.pop("daily_units")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    with caplog.at_level("WARNING"):
        weather = await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    await mock_client.aclose()

    assert len(weather.points) == 1
    assert weather.daily == []
    assert [hour.tdb for hour in weather.calendar_hours] == [31.0]
    assert "missing daily weather" in caplog.text


@pytest.mark.parametrize(
    "bad_sunrise",
    [
        pytest.param("not-a-sunrise", id="unparseable"),
        pytest.param("{today}", id="date-only"),
        pytest.param("{next_day}T06:30", id="other-calendar-day"),
        pytest.param("", id="empty-polar"),
    ],
)
async def test_fetch_weather_forecast_keeps_daily_row_when_sunrise_is_invalid(
    bad_sunrise: str,
) -> None:
    """A bad sunrise only clears daylight; the rest of that day's details are kept."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    next_day = now + timedelta(days=1)
    payload = _hourly_payload(
        times=[now, next_day],
        tdb=[31.0, 32.0],
        rh=[62.0, 61.0],
        wind=[1.5, 1.6],
        radiation=[720.0, 710.0],
    )
    payload["daily"]["sunrise"][0] = bad_sunrise.format(
        today=now.strftime("%Y-%m-%d"),
        next_day=next_day.strftime("%Y-%m-%d"),
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-33.847,
        longitude=151.067,
        timezone_name="UTC",
    )
    await mock_client.aclose()

    assert [row.date_local for row in weather.daily] == [now.date(), next_day.date()]
    first, second = weather.daily
    assert first.sunrise_local is None
    assert first.sunset_local == "19:45"
    assert first.precipitation_probability_max_pct == pytest.approx(80.0)
    assert second.sunrise_local == "06:30"


@pytest.mark.parametrize(
    ("mutate_payload", "expected_uv_index"),
    [
        pytest.param(
            lambda payload: payload["hourly"].pop("uv_index"),
            None,
            id="series-missing",
        ),
        pytest.param(
            lambda payload: payload["hourly"].__setitem__("uv_index", [1.0, 2.0]),
            None,
            id="series-misaligned",
        ),
        pytest.param(
            lambda payload: payload["hourly_units"].pop("uv_index"),
            8.5,
            id="unit-missing",
        ),
        pytest.param(
            lambda payload: payload["hourly_units"].__setitem__("uv_index", "index"),
            8.5,
            id="unit-changed",
        ),
    ],
)
async def test_fetch_weather_forecast_keeps_risk_points_when_uv_index_is_unusable(
    mutate_payload,
    expected_uv_index: float | None,
) -> None:
    """UV index only feeds weather details, so it must never fail the hourly risk path."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
        uv=[8.5],
    )
    mutate_payload(payload)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-33.847,
        longitude=151.067,
        timezone_name="UTC",
    )
    await mock_client.aclose()

    assert len(weather.points) == 1
    assert weather.points[0].tdb == pytest.approx(31.0)
    assert len(weather.calendar_hours) == 1
    hour = weather.calendar_hours[0]
    assert hour.tdb == pytest.approx(31.0)
    assert hour.uv_index == expected_uv_index


async def test_fetch_weather_forecast_treats_non_finite_daily_values_as_missing() -> None:
    """Non-finite daily metrics should be omitted without failing the forecast."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
    )
    payload["hourly"]["uv_index"][0] = "NaN"
    payload["daily"]["precipitation_probability_max"][0] = "Infinity"
    payload["daily"]["precipitation_sum"][0] = "1e309"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-33.847,
        longitude=151.067,
        timezone_name="UTC",
    )
    await mock_client.aclose()

    assert weather.calendar_hours[0].uv_index is None
    assert len(weather.daily) == 1
    row = weather.daily[0]
    assert row.precipitation_probability_max_pct is None
    assert row.precipitation_sum_mm is None


@pytest.mark.parametrize(
    "body",
    [b'{"timezone": "UTC", "hourly": {', b"<html>Service Unavailable</html>"],
    ids=["truncated_json", "html_body"],
)
async def test_fetch_weather_forecast_rejects_invalid_json_body(body: bytes) -> None:
    """A 200 response that is not valid JSON should surface the stable provider error."""

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, content=body)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    except WeatherProviderError as exc:
        assert exc.status_code == 502
        assert exc.error_code == "weather_provider_unavailable"
        assert exc.detail == "Weather provider response was not valid JSON"
    else:
        raise AssertionError("Expected WeatherProviderError for invalid JSON body")
    finally:
        await mock_client.aclose()


@pytest.mark.parametrize(
    "body",
    [b"[]", b'"forecast"', b"42", b"true", b"null"],
    ids=["array", "string", "number", "boolean", "null"],
)
async def test_fetch_weather_forecast_rejects_non_object_json_body(body: bytes) -> None:
    """A 200 response whose top-level JSON is not an object should fail validation."""

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, content=body)

    client, mock_client = _build_client(handler)

    try:
        await client.fetch_weather_forecast(
            latitude=-33.847,
            longitude=151.067,
            timezone_name="UTC",
        )
    except WeatherProviderError as exc:
        assert exc.status_code == 502
        assert exc.error_code == "weather_provider_unavailable"
        assert exc.detail == "Weather provider response was not a JSON object"
    else:
        raise AssertionError("Expected WeatherProviderError for non-object JSON body")
    finally:
        await mock_client.aclose()


async def test_fetch_weather_forecast_parses_calendar_hour_cloud_cover() -> None:
    """Cloud cover outside 0-100 % or non-numeric is missing; valid hours are kept."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    times = [now + timedelta(hours=offset) for offset in range(5)]
    payload = _hourly_payload(
        times=times,
        tdb=[28.0] * 5,
        rh=[40.0] * 5,
        wind=[2.0] * 5,
        radiation=[500.0] * 5,
        cloud=[0, 100, 55.5, 120.0, "NaN"],
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-33.847,
        longitude=151.067,
        timezone_name="UTC",
    )
    await mock_client.aclose()

    assert [hour.cloud_cover_pct for hour in weather.calendar_hours] == [
        0.0,
        100.0,
        55.5,
        None,
        None,
    ]


@pytest.mark.parametrize(
    "mutate_payload",
    [
        pytest.param(lambda payload: payload["hourly"].pop("cloud_cover"), id="series-missing"),
        pytest.param(
            lambda payload: payload["hourly"].__setitem__("cloud_cover", [1.0, 2.0]),
            id="series-misaligned",
        ),
    ],
)
async def test_fetch_weather_forecast_keeps_risk_points_when_cloud_cover_is_unusable(
    mutate_payload,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Cloud cover only feeds weather details, so it must never fail the hourly risk path."""

    now = datetime.now(tz=UTC).replace(minute=0, second=0, microsecond=0)
    payload = _hourly_payload(
        times=[now],
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        radiation=[720.0],
        uv=[8.5],
        cloud=[40.0],
    )
    mutate_payload(payload)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code=200, json=payload)

    client, mock_client = _build_client(handler)

    weather = await client.fetch_weather_forecast(
        latitude=-33.847,
        longitude=151.067,
        timezone_name="UTC",
    )
    await mock_client.aclose()

    assert len(weather.points) == 1
    [hour] = weather.calendar_hours
    assert hour.cloud_cover_pct is None
    assert hour.uv_index == pytest.approx(8.5)
    assert "hourly.cloud_cover" in caplog.text
