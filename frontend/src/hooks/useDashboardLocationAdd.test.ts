// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { retrieveLocationCoordinates } from "@/api/mapboxRetrieve";
import { suggestLocations } from "@/api/mapboxSuggest";
import type { LocationSuggestion } from "@/domain/location";
import { SportType } from "@/domain/sport";
import {
  type DashboardLocationAddErrorReason,
  useDashboardLocationAdd,
} from "@/hooks/useDashboardLocationAdd";
import { useDashboardStore } from "@/store/dashboardStore";

vi.mock("@/api/mapboxRetrieve", () => ({
  retrieveLocationCoordinates: vi.fn(),
}));
vi.mock("@/api/mapboxSuggest", () => ({ suggestLocations: vi.fn() }));

const SYDNEY_LOCATION: LocationSuggestion = {
  id: "suggestion-sydney",
  displayLabel: "Sydney, New South Wales, Australia",
  name: "Sydney",
  regionName: "New South Wales",
  countryName: "Australia",
  mapboxId: "mapbox-sydney",
  latitude: -33.847,
  longitude: 151.067,
};

let host: HTMLDivElement;
let root: Root;
let addForm: ReturnType<typeof useDashboardLocationAdd>;

function Probe({
  onRender,
}: {
  onRender: (result: ReturnType<typeof useDashboardLocationAdd>) => void;
}) {
  onRender(useDashboardLocationAdd());
  return null;
}

function fillDraft() {
  act(() => {
    useDashboardStore.getState().setDraftLocation(SYDNEY_LOCATION);
    addForm.onDraftWeekdaysChange([2, 4]);
    addForm.onDraftStartMinutesChange(1080);
    addForm.onDraftEndMinutesChange(1200);
  });
}

/** A suggestion as Mapbox suggest returns it: no coordinates yet. */
const SYDNEY_SUGGESTION: LocationSuggestion = {
  id: SYDNEY_LOCATION.id,
  displayLabel: SYDNEY_LOCATION.displayLabel,
  name: SYDNEY_LOCATION.name,
  regionName: SYDNEY_LOCATION.regionName,
  countryName: SYDNEY_LOCATION.countryName,
  mapboxId: SYDNEY_LOCATION.mapboxId,
  sessionToken: "session",
};

/** Lets pending suggest and retrieve promises settle and React re-render. */
async function flush() {
  for (let step = 0; step < 5; step += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function clickAdd(): DashboardLocationAddErrorReason | null {
  let reason: DashboardLocationAddErrorReason | null = null;
  act(() => {
    reason = addForm.onAddCardClick();
  });
  return reason;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubEnv("VITE_MAPBOX_ACCESS_TOKEN", "test-token");
  useDashboardStore.setState({
    draftSport: SportType.Soccer,
    draftLocation: null,
    cards: [],
    locationSearchInput: "",
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(Probe, {
          onRender: (result) => {
            addForm = result;
          },
        }),
      ),
    ),
  );
});

afterEach(() => {
  vi.resetAllMocks();
  act(() => root.unmount());
  host.remove();
  window.localStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("dashboard location search submit", () => {
  it("picks the top suggestion on Enter without waiting for the typing pause", async () => {
    vi.mocked(suggestLocations).mockResolvedValue([SYDNEY_SUGGESTION]);
    vi.mocked(retrieveLocationCoordinates).mockResolvedValue({
      latitude: SYDNEY_LOCATION.latitude!,
      longitude: SYDNEY_LOCATION.longitude!,
    });

    act(() => addForm.onLocationSearchInputChange("Sydney"));
    act(() => addForm.onLocationSearchSubmit());
    await flush();

    expect(suggestLocations).toHaveBeenCalledWith(
      expect.objectContaining({ query: "Sydney" }),
    );
    expect(useDashboardStore.getState().draftLocation).toEqual({
      ...SYDNEY_SUGGESTION,
      latitude: SYDNEY_LOCATION.latitude,
      longitude: SYDNEY_LOCATION.longitude,
    });
  });

  it("drops an Enter when the text changes before its suggestions arrive", async () => {
    let finishSuggest: (suggestions: LocationSuggestion[]) => void = () =>
      undefined;
    vi.mocked(suggestLocations).mockReturnValueOnce(
      new Promise((resolve) => {
        finishSuggest = resolve;
      }),
    );
    vi.mocked(suggestLocations).mockResolvedValue([SYDNEY_SUGGESTION]);

    act(() => addForm.onLocationSearchInputChange("Syd"));
    act(() => addForm.onLocationSearchSubmit());
    await flush();
    act(() => addForm.onLocationSearchInputChange("Sydn"));
    await act(async () => finishSuggest([SYDNEY_SUGGESTION]));
    // Outlast the typing pause, so suggestions for the new text arrive too.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 900));
    });
    await flush();

    expect(suggestLocations).toHaveBeenCalledWith(
      expect.objectContaining({ query: "Sydn" }),
    );
    expect(retrieveLocationCoordinates).not.toHaveBeenCalled();
    expect(useDashboardStore.getState().draftLocation).toBeNull();
  });

  it("drops an Enter when the text is edited back to a search already listed", async () => {
    vi.mocked(suggestLocations).mockImplementation(async ({ query }) =>
      query === "Sydney" ? [SYDNEY_SUGGESTION] : new Promise(() => undefined),
    );

    act(() => addForm.onLocationSearchInputChange("Sydney"));
    // Outlast the typing pause, so "Sydney" has its suggestions listed.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 900));
    });
    await flush();
    expect(addForm.locationSuggestions).toHaveLength(1);

    act(() => addForm.onLocationSearchInputChange("Sydney N"));
    act(() => addForm.onLocationSearchSubmit());
    act(() => addForm.onLocationSearchInputChange("Sydney"));
    await flush();

    expect(retrieveLocationCoordinates).not.toHaveBeenCalled();
    expect(useDashboardStore.getState().draftLocation).toBeNull();
  });

  it("acts on a second Enter for the same text after a failed lookup", async () => {
    vi.mocked(suggestLocations).mockResolvedValue([SYDNEY_SUGGESTION]);
    vi.mocked(retrieveLocationCoordinates).mockRejectedValueOnce(
      new Error("lookup failed"),
    );
    vi.mocked(retrieveLocationCoordinates).mockResolvedValue({
      latitude: SYDNEY_LOCATION.latitude!,
      longitude: SYDNEY_LOCATION.longitude!,
    });

    act(() => addForm.onLocationSearchInputChange("Sydney"));
    act(() => addForm.onLocationSearchSubmit());
    await flush();
    expect(useDashboardStore.getState().draftLocation).toBeNull();

    act(() => addForm.onLocationSearchSubmit());
    await flush();

    expect(useDashboardStore.getState().draftLocation?.displayLabel).toBe(
      SYDNEY_LOCATION.displayLabel,
    );
  });
});

describe("dashboard location add", () => {
  it("reports every failed add, including a repeated duplicate", () => {
    fillDraft();
    expect(clickAdd()).toBeNull();
    expect(useDashboardStore.getState().cards).toHaveLength(1);

    fillDraft();
    expect(clickAdd()).toBe("duplicate");
    expect(clickAdd()).toBe("duplicate");

    expect(addForm.addErrorReason).toBeNull();
    expect(useDashboardStore.getState().cards).toHaveLength(1);
  });
});
