import { afterEach, describe, expect, it, vi } from "vitest";
import {
  broadcastEventToSubscribers,
  isValidExpoPushToken,
  sendExpoPushBatch,
  shouldNotifyDevice,
} from "../worker/src/push";
import type { Env, StoredPrefs } from "../worker/src/types";

describe("worker/src/push", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("validates Expo Push tokens cleanly", () => {
    expect(isValidExpoPushToken("ExponentPushToken[abc123XYZ_-]")).toBe(true);
    expect(isValidExpoPushToken("  ExpoPushToken[token_99]  ")).toBe(true);
    expect(isValidExpoPushToken("ExponentPushToken[]")).toBe(false);
    expect(isValidExpoPushToken("fcm-token-raw")).toBe(false);
    expect(isValidExpoPushToken(null)).toBe(false);
    expect(isValidExpoPushToken(undefined)).toBe(false);
  });

  it("filters notifications by device branch and event preferences", () => {
    expect(shouldNotifyDevice(null, "Futbol", "goal")).toBe(true);

    const disabledPrefs: StoredPrefs = {
      enabled: false,
      branches: { Futbol: true, Basketbol: true, Voleybol: true },
    };
    expect(shouldNotifyDevice(disabledPrefs, "Futbol", "goal")).toBe(false);

    const prefs: StoredPrefs = {
      enabled: true,
      branches: { Futbol: true, Basketbol: false, Voleybol: true },
      events: {
        goals: true,
        cards: false,
        kickoffAndFullTime: true,
        lineups: true,
        quarterAndSetEnds: false,
      },
    };

    expect(shouldNotifyDevice(prefs, "Futbol", "goal")).toBe(true);
    expect(shouldNotifyDevice(prefs, "Futbol", "var-disallowed")).toBe(true);
    expect(shouldNotifyDevice(prefs, "Futbol", "red-card")).toBe(false);
    expect(shouldNotifyDevice(prefs, "Futbol", "kickoff")).toBe(true);
    expect(shouldNotifyDevice(prefs, "Basketbol", "quarter-end")).toBe(false);
  });

  it("sends Expo push batches with channelId/priority/ttl and collects unregistered tokens", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || "[]")) as {
        to: string;
        channelId: string;
        priority: string;
        ttl: number;
      }[];
      expect(payload).toHaveLength(3);
      expect(payload[0]).toMatchObject({
        channelId: "match-goals",
        priority: "high",
        ttl: 300,
      });

      return new Response(
        JSON.stringify({
          data: [
            { status: "ok", id: "t1" },
            {
              status: "error",
              message: "Not registered",
              details: { error: "DeviceNotRegistered" },
            },
            {
              status: "error",
              message: "Quota exceeded",
              details: { error: "MessageRateExceeded" },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const summary = await sendExpoPushBatch(
      [
        "ExponentPushToken[ok-1]",
        "ExponentPushToken[ok-1]",
        "ExponentPushToken[dead-2]",
        "ExpoPushToken[rate-3]",
        "invalid-token",
      ],
      {
        matchId: "1001",
        title: "GOOOL!",
        message: "FB 1 - 0 GS",
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(summary.attempted).toBe(3);
    expect(summary.ok).toBe(1);
    expect(summary.failed).toBe(2);
    expect(summary.unregisteredTokens).toEqual(["ExponentPushToken[dead-2]"]);
    expect(summary.errors).toEqual([
      "DeviceNotRegistered: Not registered",
      "MessageRateExceeded: Quota exceeded",
    ]);
  });

  it("handles Expo HTTP 500 and skips fetch when no valid tokens exist", async () => {
    const fetchMock = vi.fn(async () => new Response("Error", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    const emptyRes = await sendExpoPushBatch(["bad-token"], {
      matchId: "1",
      title: "Test",
      message: "Msg",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(emptyRes.attempted).toBe(0);

    const errRes = await sendExpoPushBatch(["ExponentPushToken[t1]"], {
      matchId: "1",
      title: "Test",
      message: "Msg",
    });
    expect(errRes.attempted).toBe(1);
    expect(errRes.failed).toBe(1);
    expect(errRes.errors).toEqual(["HTTP 500"]);
  });

  it("broadcasts events, clears dead Expo tokens in D1, and logs delivery", async () => {
    const executedSql: { sql: string; args: unknown[] }[] = [];

    const mockDb = {
      prepare(sql: string) {
        return {
          bind(...args: unknown[]) {
            return {
              async run() {
                executedSql.push({ sql, args });
                return { success: true };
              },
            };
          },
          async all<T>() {
            if (sql.includes("FROM devices")) {
              return {
                results: [
                  {
                    device_id: "dev-1",
                    expo_push_token: "ExponentPushToken[dead-token]",
                    ntfy_topic: "fb-private-1111",
                    prefs_json: JSON.stringify({
                      enabled: true,
                      branches: { Futbol: true, Basketbol: true },
                      events: { goals: true },
                    }),
                    updated_at: "2026-12-19T00:00:00.000Z",
                  },
                  {
                    device_id: "dev-2",
                    expo_push_token: "ExponentPushToken[muted-token]",
                    ntfy_topic: "fb-private-2222",
                    prefs_json: JSON.stringify({
                      enabled: true,
                      branches: { Futbol: false, Basketbol: true },
                    }),
                    updated_at: "2026-12-19T00:00:00.000Z",
                  },
                ] as T[],
              };
            }
            return { results: [] as T[] };
          },
          async run() {
            executedSql.push({ sql, args: [] });
            return { success: true };
          },
        };
      },
    };

    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("exp.host")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                status: "error",
                message: "Unregistered",
                details: { error: "DeviceNotRegistered" },
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response("ok", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const env = {
      DB: mockDb,
      MATCH_WATCHER: {},
    } as unknown as Env;

    await broadcastEventToSubscribers(env, {
      eventKey: "1001-goal-1-0",
      matchId: "1001",
      branch: "Futbol",
      type: "goal",
      title: "GOOOL!",
      message: "Fenerbahçe 1 - 0",
      tags: "soccer",
    });

    const ntfyCalls = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("ntfy.sh"),
    );
    expect(ntfyCalls).toHaveLength(1);
    expect(ntfyCalls[0][0]).toContain("fb-private-1111");

    const cleanupQuery = executedSql.find((q) =>
      q.sql.includes("UPDATE devices SET expo_push_token = NULL"),
    );
    expect(cleanupQuery?.args).toEqual(["ExponentPushToken[dead-token]"]);

    const logQuery = executedSql.find((q) =>
      q.sql.includes("INSERT INTO push_delivery_log"),
    );
    expect(logQuery).toBeDefined();
    expect(logQuery?.args.slice(0, 6)).toEqual([
      "1001",
      "goal",
      1,
      0,
      1,
      1,
    ]);
  });
});
