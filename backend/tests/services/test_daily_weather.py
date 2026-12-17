from __future__ import annotations

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from sma_extreme_heat_backend.clients.open_meteo import (
    CalendarHourlyWeatherPoint,
    ProviderDailyWeather,
)
from sma_extreme_heat_backend.schemas.home import WindCategory
from sma_extreme_heat_backend.services.daily_weather import build_daily_weather

SYDNEY = ZoneInfo("Australia/Sydney")


def _hours(
    start: datetime,
    *,
    step_hours: int,
    tdb: list[float | None],
    rh: list[float | None],
    wind: list[float | None],
    uv: list[float | None],
    cloud: list[float | None] | None = None,
) -> list[CalendarHourlyWeatherPoint]:
    """Build consecutive provider-local hours for aggregation tests."""

    return [
        CalendarHourlyWeatherPoint(
            time_local=start + timedelta(hours=idx * step_hours),
            tdb=tdb[idx],
            rh=rh[idx],
            v_z1=wind[idx],
            uv_index=uv[idx],
            cloud_cover_pct=cloud[idx] if cloud is not None else None,
        )
        for idx in range(len(tdb))
    ]


def _unscaled_wind(v_z1: float) -> float:
    """Leave wind unchanged; height scaling is covered by the risk service tests."""

    return v_z1


def _daily(date_local: date) -> ProviderDailyWeather:
    return ProviderDailyWeather(
        date_local=date_local,
        sunrise_local="06:30",
        sunset_local="19:45",
        precipitation_probability_max_pct=40.0,
        precipitation_sum_mm=0.5,
    )


def test_build_daily_weather_aggregates_full_calendar_day() -> None:
    """Daily details should use every provider hour of the local calendar day."""

    hours = _hours(
        datetime(2026, 3, 9, 8, 0, tzinfo=SYDNEY),
        step_hours=4,
        tdb=[10.0, 30.0, 20.0],
        rh=[50.0, 22.0, 49.0],
        wind=[1.0, 3.0, 2.0],
        uv=[1.0, 8.5, 4.0],
        cloud=[20.0, 35.0, 80.0],
    )

    [summary] = build_daily_weather(
        calendar_hours=hours, daily=[_daily(date(2026, 3, 9))], model_wind_speed=_unscaled_wind
    )

    assert summary.date == date(2026, 3, 9)
    assert summary.min_temp_c == pytest.approx(10.0)
    assert summary.min_temp_time_local == "08:00"
    assert summary.max_temp_c == pytest.approx(30.0)
    assert summary.max_temp_time_local == "12:00"
    assert summary.humidity_at_max_pct == pytest.approx(22.0)
    assert summary.humidity_at_min_pct == pytest.approx(50.0)
    assert summary.uv_index_max == pytest.approx(8.5)
    assert summary.uv_index_max_time_local == "12:00"
    assert summary.wind_at_max_ms == pytest.approx(3.0)
    assert summary.wind_at_min_ms == pytest.approx(1.0)
    assert summary.wind_category_at_max == WindCategory.LIGHT
    assert summary.wind_category_at_min == WindCategory.LIGHT
    assert summary.cloud_cover_at_max_pct == pytest.approx(35.0)
    assert summary.cloud_cover_at_min_pct == pytest.approx(20.0)
    assert summary.sunrise_local == "06:30"
    assert summary.sunset_local == "19:45"
    assert summary.precip_prob_max_pct == pytest.approx(40.0)
    assert summary.cumulative_rainfall_mm == pytest.approx(0.5)


def test_build_daily_weather_uses_earliest_hour_on_temperature_tie() -> None:
    hours = _hours(
        datetime(2026, 3, 9, 8, 0, tzinfo=SYDNEY),
        step_hours=2,
        tdb=[30.0, 30.0, 18.0],
        rh=[40.0, 55.0, 60.0],
        wind=[1.0, 1.0, 1.0],
        uv=[0.0, 0.0, 0.0],
    )

    [summary] = build_daily_weather(calendar_hours=hours, daily=[], model_wind_speed=_unscaled_wind)

    assert summary.max_temp_c == pytest.approx(30.0)
    assert summary.max_temp_time_local == "08:00"
    assert summary.humidity_at_max_pct == pytest.approx(40.0)


def test_build_daily_weather_groups_hours_by_provider_local_date() -> None:
    hours = _hours(
        datetime(2026, 3, 9, 22, 0, tzinfo=SYDNEY),
        step_hours=3,
        tdb=[12.0, 28.0],
        rh=[70.0, 30.0],
        wind=[2.0, 4.0],
        uv=[0.0, 6.0],
    )

    summaries = build_daily_weather(calendar_hours=hours, daily=[], model_wind_speed=_unscaled_wind)

    assert [summary.date for summary in summaries] == [date(2026, 3, 9), date(2026, 3, 10)]
    assert summaries[1].max_temp_c == pytest.approx(28.0)
    assert summaries[1].max_temp_time_local == "01:00"
    assert summaries[1].uv_index_max == pytest.approx(6.0)


def test_build_daily_weather_keeps_hourly_details_without_provider_daily_rows() -> None:
    """A missing or invalid daily block only clears daylight and precipitation."""

    hours = _hours(
        datetime(2026, 3, 9, 12, 0, tzinfo=SYDNEY),
        step_hours=1,
        tdb=[31.0],
        rh=[62.0],
        wind=[1.5],
        uv=[7.5],
    )

    [summary] = build_daily_weather(calendar_hours=hours, daily=[], model_wind_speed=_unscaled_wind)

    assert summary.max_temp_c == pytest.approx(31.0)
    assert summary.uv_index_max == pytest.approx(7.5)
    assert summary.wind_at_max_ms == pytest.approx(1.5)
    assert summary.sunrise_local is None
    assert summary.sunset_local is None
    assert summary.precip_prob_max_pct is None
    assert summary.cumulative_rainfall_mm is None


def test_build_daily_weather_keeps_provider_daily_row_without_hours() -> None:
    [summary] = build_daily_weather(
        calendar_hours=[], daily=[_daily(date(2026, 3, 9))], model_wind_speed=_unscaled_wind
    )

    assert summary.date == date(2026, 3, 9)
    assert summary.sunrise_local == "06:30"
    assert summary.max_temp_c is None
    assert summary.max_temp_time_local is None
    assert summary.wind_at_max_ms is None
    assert summary.wind_category_at_max is None


def test_build_daily_weather_leaves_cloud_cover_null_when_hottest_hour_lacks_it() -> None:
    """Cloud cover comes only from the hottest hour; other hours never stand in for it."""

    hours = _hours(
        datetime(2026, 3, 9, 8, 0, tzinfo=SYDNEY),
        step_hours=2,
        tdb=[20.0, 25.0, 22.0],
        rh=[50.0, 40.0, 45.0],
        wind=[1.0, 1.0, 1.0],
        uv=[2.0, 6.0, 3.0],
        cloud=[10.0, None, 70.0],
    )

    [summary] = build_daily_weather(calendar_hours=hours, daily=[], model_wind_speed=_unscaled_wind)

    assert summary.cloud_cover_at_max_pct is None
    assert summary.max_temp_time_local == "10:00"
    assert summary.cloud_cover_at_min_pct == pytest.approx(10.0)


def test_build_daily_weather_leaves_cloud_cover_null_without_any_values() -> None:
    hours = _hours(
        datetime(2026, 3, 9, 8, 0, tzinfo=SYDNEY),
        step_hours=1,
        tdb=[20.0],
        rh=[50.0],
        wind=[1.0],
        uv=[2.0],
    )

    [summary] = build_daily_weather(calendar_hours=hours, daily=[], model_wind_speed=_unscaled_wind)

    assert summary.cloud_cover_at_max_pct is None
    assert summary.cloud_cover_at_min_pct is None
    assert summary.uv_index_max == pytest.approx(2.0)


@pytest.mark.parametrize(
    ("wind_10m_ms", "expected"),
    [
        (0.0, WindCategory.CALM),
        (0.29, WindCategory.CALM),
        (0.3, WindCategory.LIGHT),
        (5.49, WindCategory.LIGHT),
        (5.5, WindCategory.MODERATE),
        (7.99, WindCategory.MODERATE),
        (8.0, WindCategory.FRESH),
        (10.79, WindCategory.FRESH),
        (10.8, WindCategory.STRONG),
        (25.0, WindCategory.STRONG),
    ],
)
def test_build_daily_weather_names_wind_with_beaufort_word(
    wind_10m_ms: float, expected: WindCategory
) -> None:
    hours = _hours(
        datetime(2026, 3, 9, 14, 0, tzinfo=SYDNEY),
        step_hours=1,
        tdb=[30.0],
        rh=[40.0],
        wind=[wind_10m_ms],
        uv=[5.0],
    )

    [summary] = build_daily_weather(calendar_hours=hours, daily=[], model_wind_speed=_unscaled_wind)

    assert summary.wind_category_at_max == expected


def test_build_daily_weather_judges_wind_word_on_10m_but_reports_model_height_speed() -> None:
    """The word follows the 10 m wind, so it equals the 1.1 m speed against scaled ranges."""

    hours = _hours(
        datetime(2026, 3, 9, 5, 0, tzinfo=SYDNEY),
        step_hours=9,
        tdb=[18.0, 33.0],
        rh=[80.0, 30.0],
        wind=[2.0, 6.0],
        uv=[0.0, 9.0],
    )

    [summary] = build_daily_weather(
        calendar_hours=hours, daily=[], model_wind_speed=lambda v_z1: v_z1 * 0.5
    )

    assert summary.wind_at_min_ms == pytest.approx(1.0)
    assert summary.wind_category_at_min == WindCategory.LIGHT
    # 3.0 m/s at model height is light on the 10 m scale, but the 10 m wind of 6.0 is moderate.
    assert summary.wind_at_max_ms == pytest.approx(3.0)
    assert summary.wind_category_at_max == WindCategory.MODERATE


def test_build_daily_weather_leaves_wind_null_when_hottest_hour_lacks_it() -> None:
    """Wind comes only from the hottest and coolest hours; other hours never stand in."""

    hours = _hours(
        datetime(2026, 3, 9, 8, 0, tzinfo=SYDNEY),
        step_hours=2,
        tdb=[20.0, 25.0, 22.0],
        rh=[50.0, 40.0, 45.0],
        wind=[1.0, None, 4.0],
        uv=[2.0, 6.0, 3.0],
    )

    [summary] = build_daily_weather(calendar_hours=hours, daily=[], model_wind_speed=_unscaled_wind)

    assert summary.wind_at_max_ms is None
    assert summary.wind_category_at_max is None
    assert summary.wind_at_min_ms == pytest.approx(1.0)
    assert summary.wind_category_at_min == WindCategory.LIGHT
