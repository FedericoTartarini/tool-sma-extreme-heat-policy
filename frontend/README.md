# Sports Medicine Australia Extreme Heat Policy Tool — Frontend

React + TypeScript + Vite frontend for the SMA Extreme Heat Policy tool.

## Overview

This app provides:

- Location-based heat stress risk assessment (via backend `POST /home/risk`)
- Evidence-based recommendations for each risk level
- Sport selection with translated labels and per-sport images
- Forecast risk chart UI backed by backend forecast points with nested inputs and heat-risk data

Based on:

- SMA Extreme Heat Risk and Response Guidelines: https://sma.org.au/resources/policies-and-guidelines/hot-weather/
- Tartarini, F. et al., 2025. A modified sports medicine Australia extreme heat policy and web tool. _Journal of Science and Medicine in Sport_. https://www.sciencedirect.com/science/article/pii/S1440244025000696

## Requirements

- Node.js 26 LTS
- pnpm 11.5.2 via Corepack

The frontend Node.js and pnpm versions are set in `package.json` and pinned in
`.github/workflows/ci.yml`, `firebase-hosting-merge.yml` and
`firebase-hosting-pull-request.yml`. Change them together.

## Setup

1. Use Node 26. Check with `node --version`. With nvm, run
   `nvm install 26 && nvm use 26`. Homebrew's `node` formula also works while
   it installs version 26.
2. Install Corepack if `corepack --version` fails. Node 25 and later no longer
   include it, so run `brew install corepack` on macOS or
   `npm install -g corepack` elsewhere.
3. Enable Corepack: `corepack enable`. `pnpm --version` then prints `11.5.2`,
   the version pinned in `package.json`.
4. Install deps: `pnpm install`
5. Create local env file: `cp .env.example .env.local`
6. Run dev server: `pnpm dev --port 5173 --strictPort`
7. Run all checks before handoff: `pnpm run ci`

## Environment (`.env.local`)

Create `frontend/.env.local` by copying `frontend/.env.example`:

```bash
cp .env.example .env.local
```

Then fill in values (do not commit real tokens/keys):

You can get a Mapbox public token for free at https://account.mapbox.com/access-tokens/ (create a free account if you don't have one).

```bash
VITE_MAPBOX_ACCESS_TOKEN=your_mapbox_public_token
VITE_API_BASE_URL=http://localhost:8000
```

Notes:

- `VITE_MAPBOX_ACCESS_TOKEN` is required for Home location `suggest + retrieve` and current-location reverse lookup.
- `VITE_API_BASE_URL` is required for backend forecast and current-risk data.
- `.env.local` is ignored by git via `*.local`.

## Dashboard flow

- Route: `/dashboard`.
- Users can save up to **10** cards, each a location, sport and weekly
  schedule. The frontend cap is
  `MAX_DASHBOARD_CARDS` in `src/domain/dashboard.ts`.
- Saved cards persist in `localStorage` via `src/pages/dashboard/browserState.ts`.
- Card metrics load through one `POST /home/risk` request per **unique**
  saved location/sport pair using the same forecast pipeline as Home. React Query
  keys use the sport and normalized coordinates (not card id), so cards with the
  same sport and location share one request. The backend also caches each
  response in memory, keyed by sport, profile, and coordinates, for
  `RISK_CACHE_TTL_SECONDS` (default 600) within a single server process.
- Dashboard heat-risk requests always use `DEFAULT_HEAT_RISK_PROFILE` (`ADULT`).
  Home profile selection does not apply on `/dashboard`.
- **Now** mode shows the stacked risk bar plus today's max on each card.
  **My schedule** shows average and min/max risk for the next upcoming session
  on each card's saved weekly schedule. **Other time period** uses the same card
  metrics for the current or next occurrence of a weekday and time range you choose in the
  dashboard mode panel; each card resolves that window in its location timezone. If
  a window is already under way and the forecast (which starts about an hour before
  now) no longer includes its start, the card shows risk from the earliest forecast
  hour and a note saying from what time the risk applies. The selected mode and other-period picker are persisted in `localStorage`
  (`dashboard-view-mode:v1`, `dashboard-other-period:v1`).

## Weekly-window development preview (#67)

Saved card schedules and dashboard view modes are documented in **Dashboard flow**
above. This section describes only the optional development panel—not the
shipped dashboard UI.

With the backend and Vite development server running, open
`/dashboard?weeklyPreview=1`. Add a dashboard card first, then choose a card,
a weekday and start/end hours in **Weekly window preview**. The panel ignores
the card's saved schedule and reuses only its forecast and the API-provided
location timezone. It does not create
additional API requests. Schedule choices in this panel are not saved; card
schedules on `/dashboard` are edited on each card and persist separately.

The panel appears only in development when the query flag is set. Production
builds do not show it. Enabling it does not change persisted cards, view mode,
or other-period settings. The Home link on a card still carries location/sport
only, not a time-window filter.

Preview panel behavior (shared weekly-window domain logic also powers **My
schedule** and **Other time period** card metrics):

- Same-day windows, with the next midnight allowed as an end; no fixed
  three-hour limit. The preview selects whole hours.
- A start at the current instant is included; already-started windows move to
  the next occurrence. The preview refreshes just after the start boundary,
  on selection changes and tab resume/focus, with a one-minute fallback.
- Missing or ambiguous DST endpoints are reported rather than shifted.
- Actual hourly samples include both endpoints. Full, uninterrupted forecast
  coverage is required; missing coverage never becomes a low-risk estimate. The
  one exception is **Other time period** cards for a window already under way:
  they are scored from the earliest forecast hour, which must still be no later
  than now, and coverage from that hour on must have no gaps.
- The preview lists hourly risk levels in a table. It does not show the
  average/min/max summaries that cards display in **My schedule** or **Other
  time period**.

Forecast sample labels use backend `time_local`; a next-day midnight end is
explicitly labelled in the summary and sample table in both languages.

The domain helpers are `weeklyWindow.ts`, `weeklyWindowForecast.ts` and
`weeklyWindowPreview.ts`, with matching `.test.ts` tests. The component test
uses jsdom and real Mantine controls; the query-adapter test supplies mocked
query states. These are not live-network end-to-end or visual-layout tests.
Run `pnpm test:ci` and `pnpm run ci` for the configured checks. Vitest collects
`src/**/*.test.{ts,tsx}`.

## Project structure (Layer-first)

| Path             | Responsibility                              |
| ---------------- | ------------------------------------------- |
| `src/app`        | app shell + site layout                     |
| `src/pages`      | route-level pages (`HomePage`, `AboutPage`) |
| `src/components` | UI components (page-specific + shared)      |
| `src/api`        | IO layer (backend + Mapbox)                 |
| `src/domain`     | pure domain types + rules                   |
| `src/hooks`      | reusable hooks (no UI copy)                 |
| `src/lib`        | pure helpers (no UI copy)                   |
| `src/config`     | app-wide config (Mantine theme)             |
| `src/i18n`       | i18n init + bundled locale JSON             |
| `src/store`      | app-wide stores (Zustand)                   |
| `src/App.tsx`    | providers + routes                          |

Import rules:

- `src/api/**`, `src/config/**`, `src/domain/**`, `src/i18n/**`, `src/lib/**` must not import from `src/components/**` or `src/pages/**`.
- `src/components/**` must not import from `src/pages/**`.
- Pages can import from any layer.

## Home flow (Mapbox + risk)

- Client state lives in `src/store/homeStore.ts` (Zustand).
- Uses the official `zustand` npm package.
- Server state uses React Query (`@tanstack/react-query`).
- Location search uses Mapbox Search Box `suggest` with neighborhood, locality, place, and city types (`neighborhood,locality,place,city`); selecting a suggestion triggers Mapbox `retrieve` in frontend to resolve coordinates. City-state and special-place results without a country context fall back to their place/name so results such as Singapore remain selectable.
- Current-location detection runs only when the user clicks **Use my location**. It uses browser geolocation followed by a Mapbox reverse lookup; it never requests device location on page load and has no IP-based fallback. A detected suburb or town carries its own Mapbox identity, matching search and saved locations, while risk uses the device coordinates. If no supported place can be identified, the error directs the user to search manually; postcode, district and state-only results are not selected.
- Search retrieval and current-location detection share one pending-request controller. Editing or clearing the location field, choosing a searched or saved place, or starting a new detection cancels older work. Cancelled results and errors cannot replace the user's latest choice.
- The geolocation phase has a 15-second watchdog, including time spent on the permission prompt. The reverse lookup has a separate 15-second limit. Either timeout restores the location button and displays an error; cancellation and completion clear the corresponding timer.
- Location labels shown in the input, dropdown, URL, and local persistence use readable `Name, Region, Country` text, for example `Auburn, New South Wales, Australia`.
- The visible location dropdown is capped to the first 3 unique Mapbox suggestions after dedupe by name, region, and country.
- Prefilled location labels restored from shared URL (`loc`) or local persistence automatically attempt `suggest + retrieve` once using exact normalized canonical label matching; old or non-canonical labels show Mapbox candidates for manual selection when suggestions are available.
- Risk API request sends `sport + latitude + longitude + profile` (no Mapbox identifiers).
- Risk API response returns a non-empty `forecast[]` plus a nested `request` block containing `sport`, `profile`, and `location`; backend defines `forecast[0]` as the earliest complete forecast point, each forecast row includes both `time_utc` and `time_local`, and frontend derives the current risk from `forecast[0]` while grouping chart days from `time_local`.
- Risk API response also returns `daily_weather[]`, one weather-details summary per local calendar day with nullable metrics (temperature, humidity, UV, wind, precipitation, sunrise/sunset). The frontend matches each summary to a forecast day by the date of `time_local`. A missing or non-array `daily_weather` is treated as empty. Malformed daily weather never rejects the response: a row without a valid `date` is dropped, and a malformed metric is set to `null` without dropping the rest of that day; both are logged with `console.warn`. Days without a summary show the weather details as unavailable.
- Risk is fetched automatically when:
  - a location is selected (searched, restored, detected or saved) and coordinates are resolved, and
  - the sport changes.
- Location and risk calculation failures are shown as bottom error toasts.
- Risk API failures keep the last valid result and do not silently fall back to fixtures.
- Backend `weather_provider_unavailable` errors are mapped to a weather-provider-specific toast.
- After a successful fetch, URL query params update (`profile`, `sport`, `loc`).
- Home remembers the sport and location the user picks on Home: a pick is saved to localStorage when it is made, together with the rest of the selection shown (a sport picked before the prefilled location has resolved is saved once it resolves). A selection that came from a URL (shared link, dashboard card, Back or Forward, reload) is not saved until the user picks something.
- Dates are formatted in the selected location timezone supplied by the backend.
- API time contract: forecast responses must carry `time_utc` as ISO-8601 UTC (`...Z`) and `time_local` as ISO-8601 local time with an explicit offset.
- Profile support is reserved for a future release. The frontend keeps the profile domain/store/API contract, but the Home filters do not currently expose a Profile select and bootstrap keeps the active profile fixed to `ADULT`.
- Public reserved profile values are `ADULT`, `UNDER_10`, `AGE_10_13`, and `AGE_14_17`.
- The current frozen profile is sent to the backend and written to URLs/local persistence for contract compatibility; restored URL/local profile values are ignored until profile selection is re-enabled.

## Weather details toggle

- The forecast section's "show weather details" switch lives in `src/store/homeUiStore.ts` (Zustand); persistence helpers live in `src/lib/homeUiPreferencesStorage.ts`.
- Stored under the localStorage key `home-ui-preferences:v1` as `{ "showWeatherDetails": boolean }`. Defaults to off; a missing or invalid value falls back to the default, and storage write failures are ignored.

## Saved locations

- Client state lives in `src/store/savedLocationsStore.ts` (Zustand); persistence helpers live in `src/lib/savedLocationsStorage.ts`, matching the `browserState.ts` pattern.
- Stored under the localStorage key `saved-locations:v1`. A non-array payload yields an empty list; invalid entries are dropped individually. A failed write is reported to the UI as `storage_unavailable` and does not update in-memory state.
- Each entry keeps a full location snapshot including coordinates, so applying a saved location skips Mapbox `suggest`/`retrieve` and triggers a risk refetch directly.
- Up to 8 saved locations, labels capped at 20 characters and deduped case-insensitively.
- Saving and switching update the UI immediately with no page reload; the list renders newest-first and is not re-sorted in the UI.
- Saved locations are created and managed inside the save dialog opened from the Home location field. If places are already saved, the bookmark stays available even when no location is currently selected, and the dialog then shows the list only.

## i18n

- Bundled languages are configured in `src/i18n/language.ts`; English is the
  default and the current selection is saved in localStorage.
- All user-facing text lives in `src/i18n/locales/<language>/translation.json`.
- Components/pages use `useTranslation()` and `t(...)`.
- Do not embed visible copy directly in components/hooks/libs.

## Formatting

- `pnpm format` (writes)
- `pnpm format:check` (CI-safe)
- `pnpm lint` (ESLint)
- `pnpm lint:ci` (ESLint + Prettier check)
- `pnpm test` (Vitest watch mode)
- `pnpm test:ci` (Vitest single run)
- `pnpm build`
- `pnpm run ci` (lint, Prettier check, tests and build: the gate in `AGENTS.md`). Not `pnpm ci`, which is pnpm's own clean-and-reinstall command.

## Deployment

Production deploys to Firebase Hosting (project `sma-extreme-heat-policy`).
`.github/workflows/firebase-hosting-merge.yml` runs `pnpm run ci` in this
directory and deploys `dist` on every push to `main`. The root `firebase.json`
holds the publish directory, SPA fallback and cache headers.

Pull requests into `main` from this repository get a preview.
`.github/workflows/firebase-hosting-pull-request.yml` builds the pull request
the same way, deploys it to the preview channel `pr<number>`, and posts the
channel URL on the pull request. A channel expires 30 days after its last
deploy. A pull request whose base is changed to `main` gets its first preview
on its next push, or when it is closed and reopened. Previews call the dev
backend, which Cloud Build deploys from `development`, so a release preview
shows backend changes before they reach production. `CORS_ORIGIN_REGEX` on both
Cloud Run services allows the preview channel origins.

Both workflows read GitHub repository variables (Settings → Secrets and
variables → Actions → Variables) and pass them to the build as the `.env`
names. All four are required:

- `VITE_API_BASE_URL`: the production backend URL, used by the merge workflow.
- `VITE_API_BASE_URL_PREVIEW`: the dev backend URL, used by the pull request
  workflow.
- `VITE_MAPBOX_ACCESS_TOKEN_PRODUCTION`: the Mapbox token "SMA frontend prod",
  used by the merge workflow. Its URL restrictions allow only the production
  URLs.
- `VITE_MAPBOX_ACCESS_TOKEN_PREVIEW`: the Mapbox token "SMA frontend deploy
  preview", used by the pull request workflow. Its URL restrictions allow
  `https://web.app`: Mapbox also allows subdomains of an allowed URL and has no
  wildcards, so it cannot allow only this site's preview channels.

## Frontend Conventions Compliance

- Prettier is mandatory: always run `pnpm format` before handoff and keep
  `pnpm lint:ci` green.
- Exported functions should include short JSDoc as required by
  `frontend/AGENTS.md`.
- Keep layouts Mantine-first (`Stack`, `Grid`, `Flex`, `Container`) and avoid
  page layout in custom CSS.
- Keep user-facing copy in i18n JSON files under `src/i18n/locales/*` and use
  translation keys in components/hooks/libs.
- Shared business state belongs in Zustand stores; avoid prop drilling for
  shared business state.
- Risk metadata is centralized in `src/domain/riskRegistry.ts` (thresholds,
  colors, icon paths, and recommendation i18n keys).
