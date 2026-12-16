// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SaveLocationModal } from "@/components/home/SaveLocationModal";
import { appTheme } from "@/config/mantineTheme";
import type { LocationSuggestion } from "@/domain/location";
import {
  SAVED_LOCATIONS_MAX,
  type SavedLocation,
  type SaveLocationRejectReason,
} from "@/domain/savedLocation";
import { tFromEn } from "@/i18n/enTestTranslate";
import enTranslation from "@/i18n/locales/en/translation.json";

const fixtures = vi.hoisted(() => {
  const perth: LocationSuggestion = {
    id: "loc-perth",
    displayLabel: "Perth, Western Australia, Australia",
    name: "Perth",
    regionName: "Western Australia",
    countryName: "Australia",
    latitude: -31.9523,
    longitude: 115.8613,
  };

  const home: SavedLocation = {
    id: "saved-home",
    label: "Home",
    createdAt: 1,
    location: perth,
  };

  return {
    perth,
    selectedLocation: perth as LocationSuggestion | null,
    savedLocations: [home] as SavedLocation[],
    saveLocation: vi.fn(),
    removeLocation: vi.fn(),
    selectLocation: vi.fn(),
  };
});

vi.mock("@mantine/core", async (importOriginal) => {
  const React = await import("react");
  const actual = await importOriginal<typeof import("@mantine/core")>();

  return {
    ...actual,
    Modal: ({
      children,
      title,
    }: {
      children: React.ReactNode;
      title: React.ReactNode;
    }) => React.createElement("div", null, title, children),
  };
});

vi.mock("react-i18next", async () => {
  const { tFromEn: translate } = await import("@/i18n/enTestTranslate");

  return {
    useTranslation: () => ({
      t: translate,
    }),
  };
});

vi.mock("@/store/homeStore", () => ({
  useHomeStore: (
    selector: (state: {
      selectedLocation: LocationSuggestion | null;
      selectLocation: (location: LocationSuggestion) => void;
    }) => unknown,
  ) =>
    selector({
      selectedLocation: fixtures.selectedLocation,
      selectLocation: fixtures.selectLocation,
    }),
}));

vi.mock("@/store/savedLocationsStore", () => ({
  useSavedLocationsStore: (
    selector: (state: {
      savedLocations: SavedLocation[];
      saveLocation: () => { status: "saved"; id: string };
      removeLocation: (
        id: string,
      ) =>
        | { status: "removed" }
        | { status: "rejected"; reason: "storage_unavailable" };
    }) => unknown,
  ) =>
    selector({
      savedLocations: fixtures.savedLocations,
      saveLocation: fixtures.saveLocation,
      removeLocation: fixtures.removeLocation,
    }),
}));

const REJECT_REASONS: SaveLocationRejectReason[] = [
  "empty_label",
  "duplicate_label",
  "limit_reached",
  "missing_coordinates",
  "storage_unavailable",
];

function renderModal(): string {
  return renderToStaticMarkup(
    <MantineProvider theme={appTheme}>
      <SaveLocationModal opened onClose={() => undefined} />
    </MantineProvider>,
  );
}

describe("SaveLocationModal", () => {
  it("shows the location being saved and the name field", () => {
    fixtures.selectedLocation = fixtures.perth;
    const markup = renderModal();

    expect(markup).toContain(tFromEn("home.savedLocations.modalTitle"));
    expect(markup).toContain(fixtures.perth.displayLabel);
    expect(markup).toContain(
      tFromEn("home.savedLocations.savingLocationNameHint"),
    );
    expect(markup).toContain(tFromEn("home.savedLocations.labelInput"));
    expect(markup).toContain(tFromEn("home.savedLocations.confirm"));
    expect(markup).toContain(tFromEn("home.savedLocations.edit"));
  });

  it("offers Close (not Cancel) while nothing is typed and keeps Save disabled", () => {
    fixtures.selectedLocation = fixtures.perth;
    const markup = renderModal();

    // Removals persist immediately and no name is typed yet, so nothing can be cancelled.
    expect(markup).toContain(tFromEn("home.savedLocations.close"));
    expect(markup).not.toContain(">Cancel<");

    // An empty name must not be submittable; that click used to surface empty_label.
    const saveLabel = tFromEn("home.savedLocations.confirm");
    const saveButton = markup.match(
      new RegExp(
        `<button[^>]*>(?:(?!</button>)[\\s\\S])*?${saveLabel}(?:(?!</button>)[\\s\\S])*?</button>`,
      ),
    )?.[0];
    expect(saveButton).toBeDefined();
    expect(saveButton).toContain("disabled");
    expect(markup).not.toContain(
      tFromEn("home.savedLocations.errors.empty_label"),
    );
  });

  it("opens as a switch-only list when no location is selected", () => {
    fixtures.selectedLocation = null;
    const markup = renderModal();

    expect(markup).toContain(tFromEn("home.savedLocations.savedListTitle"));
    expect(markup).toContain("Home");
    expect(markup).not.toContain(fixtures.perth.displayLabel);
    expect(markup).not.toContain(
      tFromEn("home.savedLocations.savingLocationNameHint"),
    );
    expect(markup).not.toContain(tFromEn("home.savedLocations.labelInput"));
  });

  it("maps every reject reason through locale copy with interpolation placeholders", () => {
    expect(
      Object.keys(enTranslation.home.savedLocations.errors).sort(),
    ).toEqual([...REJECT_REASONS].sort());

    for (const reason of REJECT_REASONS) {
      const message = tFromEn(`home.savedLocations.errors.${reason}`, {
        max: SAVED_LOCATIONS_MAX,
      });

      expect(message.trim().length).toBeGreaterThan(0);
      expect(message).not.toMatch(/\{\{/);
    }

    expect(
      tFromEn("home.savedLocations.errors.limit_reached", {
        max: SAVED_LOCATIONS_MAX,
      }),
    ).toContain(String(SAVED_LOCATIONS_MAX));
  });
});

describe("SaveLocationModal onSaved", () => {
  function renderInteractive(onSaved: () => void) {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      })),
    );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <MantineProvider theme={appTheme} env="test">
          <SaveLocationModal
            opened
            onClose={() => undefined}
            onSaved={onSaved}
          />
        </MantineProvider>,
      ),
    );

    const typeName = (name: string) => {
      const input = host.querySelector<HTMLInputElement>("input")!;
      const setValue = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      act(() => {
        setValue.call(input, name);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    const clickSave = () => {
      const saveButton = Array.from(host.querySelectorAll("button")).find(
        (button) =>
          button.textContent === tFromEn("home.savedLocations.confirm"),
      )!;
      act(() => saveButton.click());
    };
    const cleanup = () => {
      act(() => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    };

    return { host, typeName, clickSave, cleanup };
  }

  it("calls onSaved once after a successful save", () => {
    fixtures.selectedLocation = fixtures.perth;
    fixtures.saveLocation.mockReturnValueOnce({ status: "saved", id: "new" });
    const onSaved = vi.fn();
    const view = renderInteractive(onSaved);

    view.typeName("Work");
    view.clickSave();

    expect(onSaved).toHaveBeenCalledTimes(1);
    view.cleanup();
  });

  it("does not call onSaved when the save is rejected", () => {
    fixtures.selectedLocation = fixtures.perth;
    fixtures.saveLocation.mockReturnValueOnce({
      status: "rejected",
      reason: "duplicate_label",
    });
    const onSaved = vi.fn();
    const view = renderInteractive(onSaved);

    view.typeName("Home");
    view.clickSave();

    expect(onSaved).not.toHaveBeenCalled();
    expect(view.host.textContent).toContain(
      tFromEn("home.savedLocations.errors.duplicate_label", {
        max: SAVED_LOCATIONS_MAX,
      }),
    );
    view.cleanup();
  });
});
