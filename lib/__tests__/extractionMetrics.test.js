import { describe, it, expect } from "vitest";
import {
  summarizeCalloutsByType,
  calloutMatchRate,
} from "../extractionMetrics.js";

describe("summarizeCalloutsByType", () => {
  it("handles empty input", () => {
    expect(summarizeCalloutsByType(null)).toEqual({ total: 0, byType: {} });
  });

  it("groups types", () => {
    const s = summarizeCalloutsByType([
      { type: "author_year" },
      { type: "numbered" },
      {},
    ]);
    expect(s.total).toBe(3);
    expect(s.byType.author_year).toBe(1);
    expect(s.byType.numbered).toBe(1);
    expect(s.byType.unknown).toBe(1);
  });
});

describe("calloutMatchRate", () => {
  it("returns 0 without callouts", () => {
    expect(calloutMatchRate(0, 0)).toBe(0);
  });

  it("computes ratio", () => {
    expect(calloutMatchRate(10, 4)).toBe(0.4);
  });
});
