// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NuqsAdapter } from "nuqs/adapters/react-router/v7";
import { act, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { retrieveLocationCoordinates } from "@/api/mapboxRetrieve";
import { suggestLocations } from "@/api/mapboxSuggest";
import { buildDashboardHomePath } from "@/domain/dashboard";
import type { LocationSuggestion } from "@/domain/location";
import { SportType } from "@/domain/sport";
import { useHomeLocationSuggest } from "@/hooks/useHomeLocationSuggest";
import { useHomeUrlSync } from "@/hooks/useHomeUrlSync";
import { useHomeBootstrap } from "@/pages/home/useHomeBootstrap";
import { useHomeStore } from "@/store/homeStore";

vi.mock("@/api/mapboxRetrieve", () => ({
  retrieveLocationCoordinates: vi.fn(),
}));
vi.mock("@/api/mapboxSuggest", () => ({ suggestLocations: vi.fn() }));
vi.mock("@mantine/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@mantine/hooks")>()),
  useDebouncedValue: (value: unknown) => [value],
}));

const DEFAULT_LOCATION = "North Sydney, New South Wales, Australia";
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      key === "home.sections.filters.defaultLocation" ? DEFAULT_LOCATION : key,
  }),
}));

function place(name: string, regionName: string): LocationSuggestion {
  return {
    id: `mbx-${name}`,
    mapboxId: `mbx-${name}`,
    name,
    regionName,
    countryName: "Australia",
    displayLabel: `${name}, ${regionName}, Australia`,
  };
}

const perth = place("Perth", "Western Australia");
const darwin = place("Darwin", "Northern Territory");
const northSydney = place("North Sydney", "New South Wales");
const PLACES = [perth, darwin, northSydney];
const coordinates = { latitude: -31.95, longitude: 115.86 };

const SHARED_LINK = buildDashboardHomePath(
  SportType.Basketball,
  perth.displayLabel,
);

let suggest: ReturnType<typeof useHomeLocationSuggest> | null = null;

function HomeProbe() {
  const { setQueryStates } = useHomeBootstrap();
  const suggestResult = useHomeLocationSuggest();
  const hasSelectedLocation = useHomeStore(
    (state) => state.selectedLocation !== null,
  );
  // Stands in for a successful risk fetch.
  useHomeUrlSync({ setQueryStates, canSyncSelection: hasSelectedLocation });
  useLayoutEffect(() => {
    suggest = suggestResult;
  });
  return null;
}

let root: Root | null = null;
let container: HTMLElement | null = null;
let router: ReturnType<typeof createBrowserRouter> | null = null;
let queryClient: QueryClient | null = null;

const sleep = (ms: number) =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

/** Lets suggest, retrieve, the nuqs URL write and the save all settle. */
async function settle() {
  for (let step = 0; step < 4; step += 1) {
    await act(async () => {
      await sleep(40);
    });
  }
}

/** Starts the app at the current URL, the way a page load does. */
async function loadPage() {
  useHomeStore.setState(useHomeStore.getInitialState());
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  router = createBrowserRouter([
    { path: "/", element: <HomeProbe /> },
    { path: "/dashboard", element: null },
  ]);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      <QueryClientProvider client={queryClient!}>
        <NuqsAdapter>
          <RouterProvider router={router!} />
        </NuqsAdapter>
      </QueryClientProvider>,
    ),
  );
  await settle();
}

function closePage() {
  act(() => root?.unmount());
  container?.remove();
  router?.dispose();
  queryClient?.clear();
  root = null;
  router = null;
}

/** Opens the app at a URL in a new history entry with no router state. */
async function open(url: string) {
  window.history.pushState(null, "", url);
  await loadPage();
}

async function reload() {
  closePage();
  await loadPage();
}

async function goToDashboard() {
  await act(async () => {
    await router!.navigate("/dashboard");
  });
  await settle();
}

async function clickCard(sport: SportType, location: LocationSuggestion) {
  await act(async () => {
    await router!.navigate(
      buildDashboardHomePath(sport, location.displayLabel),
    );
  });
  await settle();
}

async function back() {
  await act(async () => {
    window.history.back();
    await sleep(40);
  });
  await settle();
}

async function pickSport(sport: SportType) {
  act(() => useHomeStore.getState().setSport(sport));
  await settle();
}

/** A saved-location chip and "use my location" both end in this store action. */
async function pickResolvedLocation(location: LocationSuggestion) {
  act(() =>
    useHomeStore.getState().selectLocation({ ...location, ...coordinates }),
  );
  await settle();
}

async function typeLocation(text: string) {
  act(() => suggest!.onLocationSearchInputChange(text));
  await settle();
}

async function pickFromSearch(text: string, location: LocationSuggestion) {
  await typeLocation(text);
  act(() => suggest!.onLocationOptionSubmit(location.id));
  await settle();
}

function saved(): { sport: string; loc: string } | null {
  const raw = window.localStorage.getItem("home-filters:v1");
  if (!raw) {
    return null;
  }
  const { sport, loc } = JSON.parse(raw) as { sport: string; loc: string };
  return { sport, loc };
}

function shown() {
  const { sport, selectedLocation } = useHomeStore.getState();
  return { sport, loc: selectedLocation?.displayLabel ?? null };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubEnv("VITE_MAPBOX_ACCESS_TOKEN", "test-token");
  // React Router builds a Request per navigation; Node's Request rejects
  // jsdom's AbortSignal, and these routes have no loaders to read it.
  vi.stubGlobal(
    "Request",
    class {
      url: string;
      method = "GET";
      signal: unknown;
      constructor(url: string, init?: { signal?: unknown }) {
        this.url = url;
        this.signal = init?.signal;
      }
    },
  );
  window.localStorage.clear();
  suggest = null;
  vi.mocked(retrieveLocationCoordinates).mockResolvedValue(coordinates);
  vi.mocked(suggestLocations).mockImplementation(
    async ({ query, sessionToken }) =>
      PLACES.filter((candidate) =>
        candidate.displayLabel.toLowerCase().includes(query.toLowerCase()),
      ).map((candidate) => ({ ...candidate, sessionToken })),
  );
});

afterEach(() => {
  closePage();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("what Home remembers", () => {
  it("saves a sport picked after opening a shared link", async () => {
    await open(SHARED_LINK);
    await pickSport(SportType.Running);

    expect(saved()).toEqual({
      sport: SportType.Running,
      loc: perth.displayLabel,
    });
  });

  it("saves a location picked from search after opening a shared link", async () => {
    await open(SHARED_LINK);
    await pickFromSearch("Dar", darwin);

    expect(saved()).toEqual({
      sport: SportType.Basketball,
      loc: darwin.displayLabel,
    });
  });

  it("saves nothing for a shared link when nothing is picked", async () => {
    await open(SHARED_LINK);

    expect(shown()).toEqual({
      sport: SportType.Basketball,
      loc: perth.displayLabel,
    });
    expect(saved()).toBeNull();
  });

  it("saves nothing after shared link, dashboard, card, then Back twice", async () => {
    await open(SHARED_LINK);
    await goToDashboard();
    await clickCard(SportType.Running, darwin);
    const shownAfterCard = shown();
    const savedAfterCard = saved();
    await back();
    await back();

    expect(shownAfterCard).toEqual({
      sport: SportType.Running,
      loc: darwin.displayLabel,
    });

    expect(shown()).toEqual({
      sport: SportType.Basketball,
      loc: perth.displayLabel,
    });
    expect({ savedAfterCard, savedAfterBack: saved() }).toEqual({
      savedAfterCard: null,
      savedAfterBack: null,
    });
  });

  it("saves nothing for a dashboard card visit when nothing is picked", async () => {
    await open("/dashboard");
    await clickCard(SportType.Running, darwin);

    expect(shown()).toEqual({
      sport: SportType.Running,
      loc: darwin.displayLabel,
    });
    expect(saved()).toBeNull();
  });

  it("saves a pick made after reloading the user's own Home URL", async () => {
    await open("/");
    await pickSport(SportType.Running);
    await reload();
    await pickSport(SportType.Basketball);

    expect(saved()).toEqual({
      sport: SportType.Basketball,
      loc: DEFAULT_LOCATION,
    });
  });

  it("saves a pick after direct visit, dashboard, card, then Back twice", async () => {
    await open("/");
    await goToDashboard();
    await clickCard(SportType.Running, darwin);
    await back();
    await back();
    await pickSport(SportType.Basketball);

    expect(saved()).toEqual({
      sport: SportType.Basketball,
      loc: DEFAULT_LOCATION,
    });
  });

  it("saves a location picked through the store's pick action", async () => {
    await open(SHARED_LINK);
    await pickResolvedLocation(darwin);

    expect(saved()).toEqual({
      sport: SportType.Basketball,
      loc: darwin.displayLabel,
    });
  });

  it("saves nothing on a first visit that shows the default location", async () => {
    await open("/");

    expect(shown().loc).toBe(DEFAULT_LOCATION);
    expect(saved()).toBeNull();
  });

  it("shows the saved filters on a bare Home URL without saving them again", async () => {
    window.localStorage.setItem(
      "home-filters:v1",
      JSON.stringify({
        profile: "ADULT",
        sport: SportType.Running,
        loc: darwin.displayLabel,
      }),
    );
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    await open("/");

    expect(shown()).toEqual({
      sport: SportType.Running,
      loc: darwin.displayLabel,
    });
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });

  it("saves a sport picked before the link's location has resolved", async () => {
    let finishRetrieve: (value: typeof coordinates) => void = () => undefined;
    vi.mocked(retrieveLocationCoordinates).mockReturnValue(
      new Promise((resolve) => {
        finishRetrieve = resolve;
      }),
    );
    await open(SHARED_LINK);
    expect(shown().loc).toBeNull();
    await pickSport(SportType.Running);
    expect(saved()).toBeNull();
    await act(async () => finishRetrieve(coordinates));
    await settle();

    expect(saved()).toEqual({
      sport: SportType.Running,
      loc: perth.displayLabel,
    });
  });

  it("does not carry a waiting sport pick over to a card's selection", async () => {
    await open(SHARED_LINK);
    await typeLocation("Dar");
    await pickSport(SportType.Cycling);
    await goToDashboard();
    await clickCard(SportType.Running, darwin);

    expect(shown()).toEqual({
      sport: SportType.Running,
      loc: darwin.displayLabel,
    });
    expect(saved()).toBeNull();
  });

  it("saves nothing when the sport that is already selected is picked again", async () => {
    await open(SHARED_LINK);
    await pickSport(SportType.Basketball);

    expect(saved()).toBeNull();
  });
});
