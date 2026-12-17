from __future__ import annotations

from datetime import date, datetime
from enum import StrEnum
from typing import ClassVar

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, field_validator
from pythermalcomfort.models.sports_heat_stress_risk import Sports

ALLOWED_SPORTS: tuple[str, ...] = tuple(sorted(name for name in dir(Sports) if name.isupper()))


class RiskProfile(StrEnum):
    """Public profile values accepted by the home-risk API."""

    ADULT = "ADULT"
    UNDER_10 = "UNDER_10"
    AGE_10_13 = "AGE_10_13"
    AGE_14_17 = "AGE_14_17"


class RiskRequest(BaseModel):
    """Validated request payload for `/home/risk`."""

    sport: str = Field(min_length=1)
    latitude: FiniteFloat = Field(ge=-90, le=90)
    longitude: FiniteFloat = Field(ge=-180, le=180)
    profile: RiskProfile

    _allowed_sports: ClassVar[set[str]] = set(ALLOWED_SPORTS)

    @field_validator("sport")
    @classmethod
    def validate_sport(cls, value: str) -> str:
        """Require the exact pythermalcomfort `Sports` enum member name."""

        if value not in cls._allowed_sports:
            raise ValueError("sport must use official pythermalcomfort Sports enum name")
        return value


class LocationSummary(BaseModel):
    """Resolved location context for the forecast response."""

    latitude: FiniteFloat = Field(ge=-90, le=90)
    longitude: FiniteFloat = Field(ge=-180, le=180)
    timezone: str = Field(min_length=1)


class RequestSummary(BaseModel):
    """Shared request context returned with the forecast response."""

    sport: str = Field(min_length=1)
    profile: RiskProfile
    location: LocationSummary


class ForecastInputs(BaseModel):
    """Public weather and MRT inputs used for one forecast point."""

    tdb: FiniteFloat
    tr: FiniteFloat
    rh: FiniteFloat
    v_z1: FiniteFloat
    sol_radiation_dir: FiniteFloat


class ForecastHeatRisk(BaseModel):
    """pythermalcomfort heat-risk output for one forecast point."""

    model_config = ConfigDict(extra="allow")

    risk_level_interpolated: FiniteFloat
    t_medium: FiniteFloat
    t_high: FiniteFloat
    t_extreme: FiniteFloat
    recommendation: str = Field(min_length=1)


class ForecastPoint(BaseModel):
    """One forecast point with UTC and location-local time plus calculated risk."""

    time_utc: datetime
    time_local: datetime
    inputs: ForecastInputs
    heat_risk: ForecastHeatRisk


class WindCategory(StrEnum):
    """Beaufort-based wind strength word, judged on the provider's 10 m wind."""

    CALM = "calm"
    LIGHT = "light"
    MODERATE = "moderate"
    FRESH = "fresh"
    STRONG = "strong"


class DailyWeatherSummary(BaseModel):
    """Daily weather summary for one location-local calendar day."""

    date: date
    sunrise_local: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    sunset_local: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    uv_index_max: FiniteFloat | None = None
    precip_prob_max_pct: FiniteFloat | None = None
    cumulative_rainfall_mm: FiniteFloat | None = None
    max_temp_c: FiniteFloat | None = None
    min_temp_c: FiniteFloat | None = None
    max_temp_time_local: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    min_temp_time_local: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    humidity_at_max_pct: FiniteFloat | None = None
    humidity_at_min_pct: FiniteFloat | None = None
    uv_index_max_time_local: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    cloud_cover_at_max_pct: FiniteFloat | None = None
    cloud_cover_at_min_pct: FiniteFloat | None = None
    wind_at_max_ms: FiniteFloat | None = None
    wind_at_min_ms: FiniteFloat | None = None
    wind_category_at_max: WindCategory | None = None
    wind_category_at_min: WindCategory | None = None


class RiskResponse(BaseModel):
    """Forecast-centric response contract for `/home/risk`."""

    request: RequestSummary
    forecast: list[ForecastPoint] = Field(min_length=1)
    daily_weather: list[DailyWeatherSummary] = Field(default_factory=list)
