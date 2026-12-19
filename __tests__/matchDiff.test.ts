import { describe, expect, it } from "vitest";

import {
  diffEuroLeagueSnapshot,
  diffFootballSnapshot,
  type EuroLeagueSnapshot,
  type FootballSnapshot,
} from "../worker/src/matchDiff";

describe("worker/src/matchDiff", () => {
  it("emits kickoff, goal with scorer, VAR disallowed goal, red card, halftime, and fulltime for football", () => {
    const pre: FootballSnapshot = {
      matchId: "1001",
      homeTeam: "Fenerbahçe",
      awayTeam: "Galatasaray",
      state: "pre",
      homeScore: 0,
      awayScore: 0,
      redCardIds: [],
    };

    const kick: FootballSnapshot = { ...pre, state: "in", clock: "1'" };
    expect(diffFootballSnapshot(pre, kick)).toMatchObject([
      { eventKey: "1001-kickoff", type: "kickoff" },
    ]);

    const goal: FootballSnapshot = {
      ...kick,
      homeScore: 1,
      clock: "23'",
      latestGoalScorer: "Kerem Aktürkoğlu",
    };
    const goalEvents = diffFootballSnapshot(kick, goal);
    expect(goalEvents).toHaveLength(1);
    expect(goalEvents[0]).toMatchObject({
      eventKey: "1001-goal-1-0",
      type: "goal",
      title: "GOOOL! Kerem Aktürkoğlu",
    });

    const varCancel: FootballSnapshot = { ...goal, homeScore: 0, clock: "25'" };
    expect(diffFootballSnapshot(goal, varCancel)).toMatchObject([
      { eventKey: "1001-var-cancel-1-0-to-0-0", type: "var-disallowed" },
    ]);

    const red: FootballSnapshot = {
      ...varCancel,
      clock: "40'",
      redCardIds: ["rc-9"],
    };
    expect(diffFootballSnapshot(varCancel, red)).toMatchObject([
      { eventKey: "1001-red-rc-9", type: "red-card" },
    ]);

    expect(diffFootballSnapshot(red, { ...red, clock: "41'" })).toEqual([]);

    const ht: FootballSnapshot = { ...red, clock: "45'", shortDetail: "HT" };
    expect(diffFootballSnapshot(red, ht)).toMatchObject([
      { eventKey: "1001-ht", type: "halftime" },
    ]);

    const ft: FootballSnapshot = {
      ...ht,
      state: "post",
      homeScore: 2,
      awayScore: 0,
    };
    expect(diffFootballSnapshot(ht, ft)).toMatchObject([
      { eventKey: "1001-goal-2-0", type: "goal" },
      { eventKey: "1001-ft", type: "fulltime" },
    ]);
  });

  it("emits tipoff, quarter-end, and fulltime for EuroLeague games", () => {
    const pre: EuroLeagueSnapshot = {
      matchId: "el-42",
      homeTeam: "Fenerbahçe Beko",
      awayTeam: "Olympiacos",
      state: "pre",
      homeScore: 0,
      awayScore: 0,
      completedQuarters: 0,
    };

    const tip: EuroLeagueSnapshot = { ...pre, state: "in" };
    expect(diffEuroLeagueSnapshot(pre, tip)).toMatchObject([
      { eventKey: "el-42-tipoff", type: "kickoff" },
    ]);

    const q1: EuroLeagueSnapshot = {
      ...tip,
      homeScore: 24,
      awayScore: 18,
      completedQuarters: 1,
      lastQuarterScore: "1.Ç: 24-18",
    };
    expect(diffEuroLeagueSnapshot(tip, q1)).toMatchObject([
      {
        eventKey: "el-42-q1",
        type: "quarter-end",
        title: "1. Çeyrek Sonucu",
      },
    ]);

    const ft: EuroLeagueSnapshot = {
      ...q1,
      state: "post",
      homeScore: 86,
      awayScore: 79,
    };
    expect(diffEuroLeagueSnapshot(q1, ft)).toMatchObject([
      { eventKey: "el-42-ft", type: "fulltime" },
    ]);
  });

  it("emits goal on in->post transition, avoids repeating stale scorer, and avoids duplicate Q4 on post", () => {
    const live: FootballSnapshot = {
      matchId: "2002",
      homeTeam: "Fenerbahçe",
      awayTeam: "Beşiktaş",
      state: "in",
      homeScore: 1,
      awayScore: 1,
      clock: "90'+4'",
      latestGoalScorer: "Eski Golcü",
      latestGoalEventId: "evt-10",
    };

    const postWithLastMinuteGoal: FootballSnapshot = {
      ...live,
      state: "post",
      homeScore: 2,
      clock: "90'+5'",
      latestGoalScorer: "Eski Golcü",
      latestGoalEventId: "evt-10",
    };

    const events = diffFootballSnapshot(live, postWithLastMinuteGoal);
    expect(events.map((e) => e.type)).toEqual(["goal", "fulltime"]);
    expect(events[0].title).toBe("GOOOL! Skor Değişti!");

    const elQ3: EuroLeagueSnapshot = {
      matchId: "el-99",
      homeTeam: "Fenerbahçe Beko",
      awayTeam: "Real Madrid",
      state: "in",
      homeScore: 65,
      awayScore: 60,
      completedQuarters: 3,
    };
    const elPost: EuroLeagueSnapshot = {
      ...elQ3,
      state: "post",
      homeScore: 84,
      awayScore: 78,
      completedQuarters: 4,
    };
    const elEvents = diffEuroLeagueSnapshot(elQ3, elPost);
    expect(elEvents.map((e) => e.type)).toEqual(["fulltime"]);
  });
});
