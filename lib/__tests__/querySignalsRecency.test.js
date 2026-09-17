import { describe, it, expect } from "vitest";
import {
  getRecencyBiasScore,
  getRecencyBiasPoints,
  detectRecencyIntent,
} from "../paper_search/querySignals.js";

describe("getRecencyBiasScore", () => {
  const now = 2026;

  it("nudges last-two-year papers even without an explicit recent query", () => {
    expect(getRecencyBiasScore(2026, { now })).toBe(1);
    expect(getRecencyBiasScore(2025, { now })).toBe(0.9);
    expect(getRecencyBiasScore(2024, { now })).toBe(0.9);
    expect(getRecencyBiasScore(2021, { now })).toBe(0.55);
    expect(getRecencyBiasScore(2016, { now })).toBe(0.2);
    expect(getRecencyBiasScore(2010, { now })).toBe(0);
  });

  it("keeps a stronger curve when the query asks for recent work", () => {
    expect(getRecencyBiasScore(2025, { now, wantsRecent: true })).toBe(1);
    expect(getRecencyBiasScore(2021, { now, wantsRecent: true })).toBe(0.75);
    expect(getRecencyBiasScore(2010, { now, wantsRecent: true })).toBe(0);
  });

  it("does not let recency points outrank a strong title match", () => {
    const recentPoints = getRecencyBiasPoints(2026, { now });
    const oldPoints = getRecencyBiasPoints(2010, { now });
    expect(recentPoints).toBeGreaterThan(oldPoints);
    expect(recentPoints).toBeLessThanOrEqual(16);
    expect(recentPoints).toBeLessThan(30);
  });

  it("still detects explicit recency language", () => {
    expect(detectRecencyIntent("recent transformer papers").wantsRecent).toBe(true);
    expect(detectRecencyIntent("transformer attention for protein folding").wantsRecent).toBe(false);
  });
});
