import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  Linking: { openURL: vi.fn() },
}));
vi.mock("expo-router", () => ({
  useIsFocused: () => true,
}));

import { computeFixturesPollingInterval } from "@/hooks/useSportsQueries";
import type { MatchData } from "@/types";

function makeMatch(overrides: Partial<MatchData>): MatchData {
  return {
    id: "m-1",
    branch: "Futbol",
    competition: "Trendyol Süper Lig",
    round: "1. Hafta",
    homeTeam: "Fenerbahçe",
    awayTeam: "Rakip",
    homeScore: null,
    awayScore: null,
    date: "7 Aralık 2026",
    time: "20:00",
    stadium: "Ülker Stadyumu",
    status: "upcoming",
    ...overrides,
  };
}

describe("computeFixturesPollingInterval", () => {
  const now = Date.parse("2026-12-07T17:00:00Z");

  it("disables polling when screen is unfocused or list is empty", () => {
    const liveMatch = makeMatch({ status: "live", homeScore: "1", awayScore: "0" });
    expect(computeFixturesPollingInterval([liveMatch], false, now)).toBe(false);
    expect(computeFixturesPollingInterval([], true, now)).toBe(false);
    expect(computeFixturesPollingInterval(undefined, true, now)).toBe(false);
  });

  it("polls every 15s when any match is live and screen is focused", () => {
    const liveMatch = makeMatch({ status: "live", homeScore: "2", awayScore: "1" });
    expect(computeFixturesPollingInterval([liveMatch], true, now)).toBe(15_000);
  });

  it("polls every 30s when an upcoming match is within the active pre-match window", () => {
    const soonMatch = makeMatch({
      status: "upcoming",
      rawDate: "2026-12-07T17:15:00Z",
    });
    expect(computeFixturesPollingInterval([soonMatch], true, now)).toBe(30_000);
  });

  it("stops polling when all matches are finished or far in the future", () => {
    const farMatch = makeMatch({
      status: "upcoming",
      rawDate: "2026-12-12T17:00:00Z",
    });
    const finishedMatch = makeMatch({
      id: "m-2",
      status: "finished",
      homeScore: "3",
      awayScore: "0",
      rawDate: "2026-12-07T16:30:00Z",
    });
    expect(computeFixturesPollingInterval([farMatch, finishedMatch], true, now)).toBe(false);
  });
});
