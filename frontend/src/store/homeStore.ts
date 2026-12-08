import { create } from "zustand";
import type { LocationSuggestion } from "@/domain/location";
import { isStartingNewLocationSearch } from "@/domain/locationSearch";
import {
  DEFAULT_HEAT_RISK_PROFILE,
  type HeatRiskProfile,
} from "@/domain/heatRiskProfile";
import { DEFAULT_SPORT_TYPE, type SportType } from "@/domain/sport";
import {
  createLatestAbortableRequestController,
  type LatestAbortableRequestController,
} from "@/lib/latestAbortableRequest";
import { savePersistedHomeFilters } from "@/pages/home/browserState";

export type LocationPrefillSource = "url" | "persisted" | "default" | "none";
export type PrefilledLocationResolveState =
  | "idle"
  | "pending"
  | "resolving"
  | "not_found"
  | "not_matched";

export interface HomeStoreBootstrapPayload {
  profile: HeatRiskProfile;
  sport: SportType;
  locationSearchInput: string;
  locationPrefillSource: LocationPrefillSource;
  prefilledLocationResolveState: PrefilledLocationResolveState;
}

interface HomeStoreState {
  isBootstrapped: boolean;
  profile: HeatRiskProfile;
  sport: SportType;
  locationSearchInput: string;
  locationPrefillSource: LocationPrefillSource;
  selectedLocation: LocationSuggestion | null;
  prefilledLocationResolveState: PrefilledLocationResolveState;
  locationSessionToken: string;
  locationRequestController: LatestAbortableRequestController;
  /**
   * Search text the user pressed Enter on before its suggestions were ready.
   * Any newer location action (edit, pick, detection, bootstrap) clears it.
   */
  pendingLocationSearchSubmit: string | null;
  /** A sport picked while no location is selected: saved once the prefilled location resolves. */
  hasUnsavedSportPick: boolean;

  bootstrap: (payload: HomeStoreBootstrapPayload) => void;
  setProfile: (profile: HeatRiskProfile) => void;
  /** The user picks a sport on Home: remembered for the next visit. */
  setSport: (sport: SportType) => void;
  setLocationSearchInput: (value: string) => void;
  /** The user picks a location on Home: remembered for the next visit. */
  selectLocation: (suggestion: LocationSuggestion) => void;
  /**
   * Applies the location resolved from a URL, saved or default label. It is
   * not a pick; it only saves a sport the user picked while it was resolving.
   */
  applyPrefilledLocation: (suggestion: LocationSuggestion) => void;
  startPrefilledLocationResolve: () => void;
  finishPrefilledLocationResolve: () => void;
  markPrefilledLocationNotFound: () => void;
  markPrefilledLocationNotMatched: () => void;
  requestLocationSearchSubmit: (query: string) => void;
  clearLocationSearchSubmit: () => void;
}

function createSessionToken(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `session-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Home remembers only what the user picks on Home, so this runs only after a
// pick: never for a selection that bootstrap or a prefilled resolve loaded.
function rememberSelection({
  profile,
  sport,
  selectedLocation,
}: HomeStoreState): void {
  if (selectedLocation) {
    savePersistedHomeFilters({
      profile,
      sport,
      loc: selectedLocation.displayLabel,
    });
  }
}

/**
 * Central Home store for filters and applied selection.
 */
export const useHomeStore = create<HomeStoreState>((set, get) => ({
  isBootstrapped: false,
  profile: DEFAULT_HEAT_RISK_PROFILE,
  sport: DEFAULT_SPORT_TYPE,
  locationSearchInput: "",
  locationPrefillSource: "none",
  selectedLocation: null,
  prefilledLocationResolveState: "idle",
  locationSessionToken: createSessionToken(),
  locationRequestController: createLatestAbortableRequestController(),
  pendingLocationSearchSubmit: null,
  hasUnsavedSportPick: false,

  bootstrap: ({
    profile,
    sport,
    locationSearchInput,
    locationPrefillSource,
    prefilledLocationResolveState,
  }) => {
    get().locationRequestController.cancel();
    set({
      isBootstrapped: true,
      profile,
      sport,
      locationSearchInput,
      locationPrefillSource,
      selectedLocation: null,
      prefilledLocationResolveState,
      locationSessionToken: createSessionToken(),
      pendingLocationSearchSubmit: null,
      hasUnsavedSportPick: false,
    });
  },
  setProfile: (profile) => set({ profile }),
  setSport: (sport) => {
    // Re-clicking the selected sport is not a pick.
    if (sport === get().sport) {
      return;
    }

    set({ sport, hasUnsavedSportPick: get().selectedLocation === null });
    rememberSelection(get());
  },
  setLocationSearchInput: (value) => {
    get().locationRequestController.cancel();
    set((state) => {
      const selectedLocationValue = state.selectedLocation?.displayLabel ?? "";
      const shouldClearSelectedLocation =
        Boolean(state.selectedLocation) && value !== selectedLocationValue;
      const isStartingNewSearch = isStartingNewLocationSearch({
        previousInput: state.locationSearchInput,
        nextInput: value,
        selectedLabel: state.selectedLocation?.displayLabel ?? null,
      });

      return {
        locationSearchInput: value,
        locationPrefillSource: "none",
        ...(shouldClearSelectedLocation ? { selectedLocation: null } : {}),
        prefilledLocationResolveState: "idle",
        pendingLocationSearchSubmit: null,
        ...(isStartingNewSearch
          ? { locationSessionToken: createSessionToken() }
          : {}),
      };
    });
  },
  selectLocation: (suggestion) => {
    get().applyPrefilledLocation(suggestion);
    rememberSelection(get());
  },
  applyPrefilledLocation: (suggestion) => {
    get().locationRequestController.cancel();
    set({
      selectedLocation: suggestion,
      locationSearchInput: suggestion.displayLabel,
      locationPrefillSource: "none",
      prefilledLocationResolveState: "idle",
      locationSessionToken: createSessionToken(),
      pendingLocationSearchSubmit: null,
    });

    if (get().hasUnsavedSportPick) {
      set({ hasUnsavedSportPick: false });
      rememberSelection(get());
    }
  },
  startPrefilledLocationResolve: () =>
    set({ prefilledLocationResolveState: "resolving" }),
  finishPrefilledLocationResolve: () =>
    set({ prefilledLocationResolveState: "idle" }),
  markPrefilledLocationNotFound: () =>
    set({ prefilledLocationResolveState: "not_found" }),
  markPrefilledLocationNotMatched: () =>
    set({ prefilledLocationResolveState: "not_matched" }),
  requestLocationSearchSubmit: (query) =>
    set({ pendingLocationSearchSubmit: query }),
  clearLocationSearchSubmit: () => set({ pendingLocationSearchSubmit: null }),
}));
