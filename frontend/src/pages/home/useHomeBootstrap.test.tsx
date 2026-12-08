// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SportType } from "@/domain/sport";
import { useHomeBootstrap } from "@/pages/home/useHomeBootstrap";
import { useHomeStore } from "@/store/homeStore";
import { renderHook } from "@/test/renderHook";

const navigation = vi.hoisted(() => ({ search: "" }));

vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: () => {
    const params = new URLSearchParams(navigation.search);
    return [
      {
        profile: params.get("profile"),
        sport: params.get("sport"),
        location: params.get("loc"),
      },
      vi.fn(),
    ];
  },
}));
vi.mock("nuqs/adapters/react-router/v7", () => ({
  useOptimisticSearchParams: () => new URLSearchParams(navigation.search),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const PERTH = "Perth, Western Australia, Australia";
const DARWIN = "Darwin, Northern Territory, Australia";

/** Opens Home at a URL, the way a page load or a link would. */
function openHome(filters: { sport: SportType; loc: string } | null) {
  navigation.search = filters ? new URLSearchParams(filters).toString() : "";
  const hook = renderHook(() => useHomeBootstrap());
  hook.unmount();
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useHomeStore.setState(useHomeStore.getInitialState());
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useHomeBootstrap", () => {
  it("starts a visit without URL filters from the saved filters", () => {
    window.localStorage.setItem(
      "home-filters:v1",
      JSON.stringify({
        profile: "ADULT",
        sport: SportType.Running,
        loc: DARWIN,
      }),
    );

    openHome(null);

    expect(useHomeStore.getState()).toMatchObject({
      sport: SportType.Running,
      locationSearchInput: DARWIN,
    });
  });

  it("starts a visit with URL filters from the URL", () => {
    openHome({ sport: SportType.Basketball, loc: PERTH });

    expect(useHomeStore.getState()).toMatchObject({
      sport: SportType.Basketball,
      locationSearchInput: PERTH,
    });
  });

  it("takes the filters of a new URL once Home has been open", () => {
    openHome({ sport: SportType.Basketball, loc: PERTH });
    openHome({ sport: SportType.Running, loc: DARWIN });

    expect(useHomeStore.getState()).toMatchObject({
      sport: SportType.Running,
      locationSearchInput: DARWIN,
    });
  });
});
