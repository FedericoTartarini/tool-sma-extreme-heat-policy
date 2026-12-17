// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tFromEn } from "@/i18n/enTestTranslate";

// What a page or map file that cannot be downloaded looks like to the app.
const failedDownload = vi.hoisted(() => () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});

vi.mock("@/pages/AboutPage", failedDownload);
vi.mock("@/components/home/LocationMap", failedDownload);
vi.mock("@/pages/HomePage", async () => {
  const { LocationMapSection } =
    await import("@/components/home/LocationMapSection");
  return {
    HomePage: () => (
      <>
        <p>Risk result</p>
        <LocationMapSection />
      </>
    ),
  };
});
vi.mock("@/hooks/useHomeHeatRisk", () => ({
  useHomeHeatRisk: () => ({
    hasCalculatedRisk: true,
    meta: { latitude: -33.8, longitude: 151.2 },
  }),
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("scrollTo", () => {});
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function renderAppAt(path: string) {
  window.history.replaceState(null, "", path);
  const { default: App } = await import("@/App");
  act(() => root.render(<App />));
}

describe("App when a file cannot be downloaded", () => {
  it("keeps the header and offers a reload when a page fails", async () => {
    await renderAppAt("/about");

    await vi.waitFor(() =>
      expect(host.textContent).toContain(tFromEn("errors.page.title")),
    );
    expect(host.textContent).toContain(tFromEn("errors.page.reload"));
    expect(host.querySelector("header")).not.toBeNull();
  });

  it("keeps the risk result when only the map fails", async () => {
    await renderAppAt("/");

    await vi.waitFor(() =>
      expect(host.textContent).toContain(
        tFromEn("home.sections.map.loadFailedBody"),
      ),
    );
    expect(host.textContent).toContain("Risk result");
  });
});
