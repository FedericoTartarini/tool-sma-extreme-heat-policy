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

export type HomeChannel = "shared" | "direct";
export type LocationPrefillSource = "url" | "persisted" | "default" | "none";
export type PrefilledLocationResolveState =
  | "idle"
  | "pending"
  | "resolving"
  | "not_found"
  | "not_matched";

export interface HomeStoreBootstrapPayload {
  channel: HomeChannel;
  profile: HeatRiskProfile;
  sport: SportType;
  locationSearchInput: string;
  locationPrefillSource: LocationPrefillSource;
  prefilledLocationResolveState: PrefilledLocationResolveState;
}

interface HomeStoreState {
  isBootstrapped: boolean;
  channel: HomeChannel;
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

  bootstrap: (payload: HomeStoreBootstrapPayload) => void;
  setProfile: (profile: HeatRiskProfile) => void;
  setSport: (sport: SportType) => void;
  setLocationSearchInput: (value: string) => void;
  selectLocation: (suggestion: LocationSuggestion) => void;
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

/**
 * Central Home store for filters and applied selection.
 */
export const useHomeStore = create<HomeStoreState>((set, get) => ({
  isBootstrapped: false,
  channel: "direct",
  profile: DEFAULT_HEAT_RISK_PROFILE,
  sport: DEFAULT_SPORT_TYPE,
  locationSearchInput: "",
  locationPrefillSource: "none",
  selectedLocation: null,
  prefilledLocationResolveState: "idle",
  locationSessionToken: createSessionToken(),
  locationRequestController: createLatestAbortableRequestController(),
  pendingLocationSearchSubmit: null,

  bootstrap: ({
    channel,
    profile,
    sport,
    locationSearchInput,
    locationPrefillSource,
    prefilledLocationResolveState,
  }) => {
    get().locationRequestController.cancel();
    set({
      isBootstrapped: true,
      channel,
      profile,
      sport,
      locationSearchInput,
      locationPrefillSource,
      selectedLocation: null,
      prefilledLocationResolveState,
      locationSessionToken: createSessionToken(),
      pendingLocationSearchSubmit: null,
    });
  },
  setProfile: (profile) => set({ profile }),
  setSport: (sport) => set({ sport }),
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
    get().locationRequestController.cancel();
    set({
      selectedLocation: suggestion,
      locationSearchInput: suggestion.displayLabel,
      locationPrefillSource: "none",
      prefilledLocationResolveState: "idle",
      locationSessionToken: createSessionToken(),
      pendingLocationSearchSubmit: null,
    });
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
