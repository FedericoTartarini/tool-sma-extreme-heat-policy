import { describe, expect, it } from "vitest";
import {
  createDefaultDashboardOtherPeriodDraft,
  isRestorableDashboardOtherPeriodDraft,
  resolveDashboardOtherPeriodDraft,
} from "@/domain/dashboardOtherPeriod";

describe("dashboard other period draft", () => {
  it("resolves a complete selection", () => {
    expect(
      resolveDashboardOtherPeriodDraft({
        weekday: 2,
        startMinutes: 540,
        endMinutes: 660,
      }),
    ).toEqual({
      status: "complete",
      selection: {
        weekday: 2,
        startMinutes: 540,
        endMinutes: 660,
      },
    });
  });

  it("reports incomplete drafts", () => {
    expect(
      resolveDashboardOtherPeriodDraft({
        weekday: 2,
        startMinutes: 540,
        endMinutes: null,
      }),
    ).toEqual({ status: "incomplete" });
  });

  it("reports overnight windows as invalid", () => {
    expect(
      resolveDashboardOtherPeriodDraft({
        weekday: 2,
        startMinutes: 1080,
        endMinutes: 540,
      }),
    ).toEqual({
      status: "invalid",
      reason: "unsupported_overnight_window",
    });
  });

  // Local-time dates, because the default reads the browser-local clock.
  it("creates a default draft for today before today's range ends", () => {
    const draft = createDefaultDashboardOtherPeriodDraft(
      new Date(2026, 8, 15, 11, 59),
    );

    expect(draft.weekday).toBe(2);
    expect(draft.startMinutes).toBe(9 * 60);
    expect(draft.endMinutes).toBe(12 * 60);
    expect(resolveDashboardOtherPeriodDraft(draft).status).toBe("complete");
  });

  it("moves the default draft to tomorrow once today's range has ended", () => {
    expect(
      createDefaultDashboardOtherPeriodDraft(new Date(2026, 8, 15, 12, 0))
        .weekday,
    ).toBe(3);
  });

  it("wraps the default draft from Saturday to Sunday", () => {
    expect(
      createDefaultDashboardOtherPeriodDraft(new Date(2026, 8, 19, 18, 0))
        .weekday,
    ).toBe(0);
  });

  it("keeps a partial draft whose empty fields are null", () => {
    expect(
      isRestorableDashboardOtherPeriodDraft({
        weekday: 2,
        startMinutes: 540,
        endMinutes: null,
      }),
    ).toBe(true);
  });

  it("rejects times the hour fields cannot show and overnight ranges", () => {
    expect(
      isRestorableDashboardOtherPeriodDraft({
        weekday: 2,
        startMinutes: 90,
        endMinutes: 180,
      }),
    ).toBe(false);
    expect(
      isRestorableDashboardOtherPeriodDraft({
        weekday: 2,
        startMinutes: 1080,
        endMinutes: 540,
      }),
    ).toBe(false);
  });
});
