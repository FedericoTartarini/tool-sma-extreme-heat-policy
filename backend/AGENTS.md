# SMA backend

FastAPI, Pydantic v2, httpx, pythermalcomfort, uvicorn. Python 3.12, environment tool `uv`.

## Gate

Before handoff, from `backend/`:

```bash
UV_CACHE_DIR=/tmp/uv-cache uv run ruff check .
UV_CACHE_DIR=/tmp/uv-cache uv run pytest
UV_CACHE_DIR=/tmp/uv-cache uv run uvicorn sma_extreme_heat_backend.main:app --port 8000
```

All three pass when ruff and pytest exit 0 and, with the server running, `curl http://127.0.0.1:8000/health/ready` from a second shell prints `{"status":"ready"}`, which is what CI checks.

## Core rules (strict)

- Risk is the output of `pythermalcomfort.models.sports_heat_stress_risk.sports_heat_stress_risk`, called directly with `tdb`, `tr`, `rh`, `vr`, `sport` and returned unscored and unadjusted.
- `tr` is mean radiant temperature from the MRT pipeline: Open-Meteo `direct_normal_irradiance` as the radiation source, MRT via `pvlib` + `pythermalcomfort.models.solar_gain`. `tr = tdb` and globe temperature (`tg`) are out of scope.
- Convert Open-Meteo `wind_speed_10m` to 1.1 m with `pythermalcomfort.environment.scale_wind_speed_log(..., round_output=True)` before the model call.
- The location timezone is resolved from coordinates inside backend orchestration.
- Inputs reach the model exactly as the pipeline produced them: the MRT pipeline and wind-height scaling are the only transforms, with no clamping, default fill or remapping.
- Required forecast inputs are `tdb`, `rh`, `v_z1`, `sol_radiation_dir`, `tr`. Forecast rows with any missing or infinite (`+inf` or `-inf`) required input are skipped; if no complete row remains, return JSON `422` with `detail.unknown_inputs` and `detail.available_inputs` from the earliest candidate row. Missing and infinite fields appear in `unknown_inputs` and are `null` in `available_inputs`; finite values are preserved. When a request skips hours because of infinite required inputs, log one risk-service warning summarising all affected hours. Other pipeline warnings remain independent; negative infinite radiation can also produce an MRT negative-delta warning. Include the location timezone in the message text and structured `timezone` attribute, and each UTC timestamp and its infinite fields in the message text and structured `skipped_hours` attribute (entries contain `time_utc` and `infinite_inputs`). Cache hits and missing-only rows do not produce this warning.
- Return pythermalcomfort output in `response.heat_risk` with original field names.

## Layers

`api/routes` request/response wiring only; `schemas` validation; `services` orchestration, cache, upstream sequencing; `clients` Open-Meteo calls; `calculators` pythermalcomfort invocation only; `core` config and error types. Routes only parse, validate and delegate.

## API contract

- Route `POST /home/risk`. Request is `sport`, `latitude`, `longitude`, `profile`; `sport` is an official pythermalcomfort `Sports` enum name (e.g. `SOCCER`).
- Response: `request` (context including `sport`, `profile`, `location.timezone`), `forecast` (hourly points with `time_utc`, `time_local`, explicit inputs, raw pythermalcomfort keys under `heat_risk`) and `daily_weather` (one weather-details summary per provider-local calendar day: `date` plus nullable metrics, sent as `null` when missing). Daily weather failures never fail the risk response; `README.md` Risk Flow lists the fallback rules.
- Keys are snake_case at both boundaries. Routes take and return Pydantic schemas.
- Upstream weather data is untrusted: validate before model invocation. Upstream failures and timeouts return explicit, stable error shapes without secrets or internals.
- Tests: unit tests for calculators and services, API-level tests for route contracts, all running without network.
