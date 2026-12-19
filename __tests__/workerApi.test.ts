import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../worker/src/index";
import type { Env } from "../worker/src/types";

interface StoredDeviceRow {
  device_id: string;
  expo_push_token: string | null;
  ntfy_topic: string | null;
  prefs_json: string;
  updated_at: string;
}

interface StoredPredictionRow {
  room_code: string;
  device_id: string;
  nickname: string;
  match_id: string;
  home_score: number;
  away_score: number;
  created_at: string;
}

interface StoredMatchScheduleRow {
  match_id: string;
  branch: string;
  kickoff_ms: number;
  state: string;
}

interface BoundStatement {
  sql: string;
  args: unknown[];
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

function createInMemoryD1(initialSchedule: StoredMatchScheduleRow[] = []) {
  const deviceAuth = new Map<string, string>();
  const devices = new Map<string, StoredDeviceRow>();
  const predictions = new Map<string, StoredPredictionRow>();
  const schedule = new Map<string, StoredMatchScheduleRow>(
    initialSchedule.map((s) => [s.match_id, s]),
  );

  const executeRun = (sql: string, args: unknown[]) => {
    if (sql.includes("INSERT INTO device_auth")) {
      const [deviceId, secretHash] = args as [string, string, string];
      deviceAuth.set(deviceId, secretHash);
      return;
    }

    if (sql.includes("INSERT INTO devices")) {
      const [deviceId, expoPushToken, ntfyTopic, prefsJson, updatedAt] =
        args as [string, string | null, string | null, string, string];
      const existing = devices.get(deviceId);
      devices.set(deviceId, {
        device_id: deviceId,
        expo_push_token: expoPushToken ?? existing?.expo_push_token ?? null,
        ntfy_topic: ntfyTopic,
        prefs_json: prefsJson,
        updated_at: updatedAt,
      });
      return;
    }

    if (sql.includes("UPDATE devices SET expo_push_token = NULL")) {
      const [deviceId] = args as [string];
      const existing = devices.get(deviceId);
      if (existing) {
        existing.expo_push_token = null;
      }
      return;
    }

    if (sql.includes("INSERT INTO predictions")) {
      const [
        roomCode,
        deviceId,
        nickname,
        matchId,
        homeScore,
        awayScore,
        createdAt,
      ] = args as [string, string, string, string, number, number, string];
      predictions.set(`${roomCode}:${deviceId}:${matchId}`, {
        room_code: roomCode,
        device_id: deviceId,
        nickname,
        match_id: matchId,
        home_score: homeScore,
        away_score: awayScore,
        created_at: createdAt,
      });
    }
  };

  const executeFirst = <T>(sql: string, args: unknown[]): T | null => {
    if (sql.includes("SELECT secret_hash FROM device_auth")) {
      const secretHash = deviceAuth.get(String(args[0]));
      return secretHash ? ({ secret_hash: secretHash } as T) : null;
    }
    if (sql.includes("FROM devices WHERE device_id = ?")) {
      const row = devices.get(String(args[0]));
      return row ? ({ ...row } as T) : null;
    }
    if (sql.includes("FROM match_schedule_cache WHERE match_id = ?")) {
      const row = schedule.get(String(args[0]));
      return row ? ({ kickoff_ms: row.kickoff_ms, state: row.state } as T) : null;
    }
    return null;
  };

  const executeAll = <T>(sql: string, args: unknown[]): { results: T[] } => {
    if (sql.includes("FROM match_schedule_cache")) {
      return { results: Array.from(schedule.values()) as T[] };
    }
    if (sql.includes("FROM predictions WHERE room_code = ? AND match_id = ?")) {
      const [roomCode, matchId] = args as [string, string];
      const rows = Array.from(predictions.values()).filter(
        (r) => r.room_code === roomCode && r.match_id === matchId,
      );
      return { results: rows as T[] };
    }
    if (sql.includes("FROM predictions WHERE room_code = ?")) {
      const [roomCode] = args as [string];
      const rows = Array.from(predictions.values()).filter(
        (r) => r.room_code === roomCode,
      );
      return { results: rows as T[] };
    }
    return { results: [] as T[] };
  };

  const makeStmt = (sql: string, args: unknown[] = []): BoundStatement => ({
    sql,
    args,
    async first<T>() {
      return executeFirst<T>(sql, args);
    },
    async all<T>() {
      return executeAll<T>(sql, args);
    },
    async run() {
      executeRun(sql, args);
      return { success: true };
    },
  });

  const db = {
    prepare(sql: string) {
      return {
        ...makeStmt(sql, []),
        bind(...args: unknown[]) {
          return makeStmt(sql, args);
        },
      };
    },
    async batch(stmts: BoundStatement[]) {
      for (const s of stmts) {
        await s.run();
      }
      return [];
    },
  };

  return {
    env: {
      DB: db,
      MATCH_WATCHER: {},
    } as unknown as Env,
    devices,
  };
}

describe("worker/src/index HTTP API", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("handles CORS preflight and GET /health", async () => {
    const { env } = createInMemoryD1();
    const optRes = await worker.fetch(
      new Request("https://worker.test/health", { method: "OPTIONS" }),
      env,
    );
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const healthRes = await worker.fetch(
      new Request("https://worker.test/health"),
      env,
    );
    expect(healthRes.status).toBe(200);
    const body = (await healthRes.json()) as { ok: boolean; service: string };
    expect(body.ok).toBe(true);
    expect(body.service).toBe("fenerbahce-match-engine");
  });

  it("enforces strict host allowlist and TTL clamping on GET /v1/proxy", async () => {
    const { env } = createInMemoryD1();

    const badUrlRes = await worker.fetch(
      new Request("https://worker.test/v1/proxy?url=not-a-url"),
      env,
    );
    expect(badUrlRes.status).toBe(400);

    const blockedHostRes = await worker.fetch(
      new Request("https://worker.test/v1/proxy?url=https://evil.example.com/a"),
      env,
    );
    expect(blockedHostRes.status).toBe(403);

    const httpSchemeRes = await worker.fetch(
      new Request("https://worker.test/v1/proxy?url=http://site.api.espn.com/x"),
      env,
    );
    expect(httpSchemeRes.status).toBe(403);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ ok: true, events: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const allowedRes = await worker.fetch(
      new Request(
        "https://worker.test/v1/proxy?url=https%3A%2F%2Fsite.api.espn.com%2Ftest&ttl=999",
      ),
      env,
    );
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers.get("Cache-Control")).toBe("public, max-age=300");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const redirected = new Response("nope", { status: 200 });
        Object.defineProperty(redirected, "url", {
          value: "https://evil-redirect.example.com/leak",
        });
        return redirected;
      }),
    );

    const redirectBlockedRes = await worker.fetch(
      new Request(
        "https://worker.test/v1/proxy?url=https%3A%2F%2Fsite.api.espn.com%2Fredirect",
      ),
      env,
    );
    expect(redirectBlockedRes.status).toBe(403);
  });

  it("serves aggregated edge news on GET /v1/news", async () => {
    const { env } = createInMemoryD1();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("aspor.com.tr")) {
          return new Response(
            `<rss><channel><item><title>Fenerbahçe Haber</title><link>https://www.aspor.com.tr/1</link></item></channel></rss>`,
            { status: 200 },
          );
        }
        return new Response("", { status: 404 });
      }),
    );

    const res = await worker.fetch(
      new Request("https://worker.test/v1/news"),
      env,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=180");
    const json = (await res.json()) as { ok: boolean; news: unknown[] };
    expect(json.ok).toBe(true);
    expect(json.news).toHaveLength(1);
  });

  it("authenticates devices with X-Device-Secret, preserves Expo token, and dispatches test-push", async () => {
    const { env, devices } = createInMemoryD1();
    const secret = "super-secret-device-key-123456";

    const unauthRes = await worker.fetch(
      new Request("https://worker.test/devices/register", {
        method: "POST",
        body: JSON.stringify({ deviceId: "dev_alpha1" }),
      }),
      env,
    );
    expect(unauthRes.status).toBe(401);

    const regRes = await worker.fetch(
      new Request("https://worker.test/devices/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Secret": secret,
        },
        body: JSON.stringify({
          deviceId: "dev_alpha1",
          expoPushToken: "ExponentPushToken[abc-123]",
          ntfyTopic: "fenerbahce-canli-1907",
          prefs: { enabled: true },
        }),
      }),
      env,
    );
    expect(regRes.status).toBe(200);
    const regJson = (await regRes.json()) as {
      ok: boolean;
      hasExpoPushToken: boolean;
      hasNtfyTopic: boolean;
    };
    expect(regJson).toMatchObject({
      ok: true,
      hasExpoPushToken: true,
      hasNtfyTopic: false,
    });

    const reregRes = await worker.fetch(
      new Request("https://worker.test/devices/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Secret": secret,
        },
        body: JSON.stringify({
          deviceId: "dev_alpha1",
          expoPushToken: null,
          ntfyTopic: "fb-private-998877",
          prefs: { enabled: true },
        }),
      }),
      env,
    );
    expect(reregRes.status).toBe(200);
    expect(devices.get("dev_alpha1")?.expo_push_token).toBe(
      "ExponentPushToken[abc-123]",
    );
    expect(devices.get("dev_alpha1")?.ntfy_topic).toBe("fb-private-998877");

    const wrongSecretRes = await worker.fetch(
      new Request("https://worker.test/devices/dev_alpha1", {
        headers: { "X-Device-Secret": "wrong-secret-key-999999" },
      }),
      env,
    );
    expect(wrongSecretRes.status).toBe(403);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("exp.host")) {
          return new Response(JSON.stringify({ data: [{ status: "ok" }] }), {
            status: 200,
          });
        }
        return new Response("ok", { status: 200 });
      }),
    );

    const testPushRes = await worker.fetch(
      new Request("https://worker.test/devices/test-push", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Secret": secret,
        },
        body: JSON.stringify({ deviceId: "dev_alpha1" }),
      }),
      env,
    );
    expect(testPushRes.status).toBe(200);
    const testPushJson = (await testPushRes.json()) as {
      ok: boolean;
      expo: { attempted: number; ok: number };
      ntfy: { attempted: boolean; ok: boolean };
    };
    expect(testPushJson.expo).toMatchObject({ attempted: 1, ok: 1 });
    expect(testPushJson.ntfy).toMatchObject({ attempted: true, ok: true });
  });

  it("enforces kickoff locks on predictions and anonymizes room predictions", async () => {
    const { env } = createInMemoryD1([
      {
        match_id: "m-started",
        branch: "Futbol",
        kickoff_ms: Date.now() - 60_000,
        state: "in",
      },
      {
        match_id: "m-open",
        branch: "Futbol",
        kickoff_ms: Date.now() + 3_600_000,
        state: "pre",
      },
    ]);

    const secret = "pred-secret-device-key-01";
    const lockedRes = await worker.fetch(
      new Request("https://worker.test/predictions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Secret": secret,
        },
        body: JSON.stringify({
          roomCode: "FB1907",
          nickname: "Alex",
          deviceId: "dev_pred1",
          matchId: "m-started",
          homeScore: 2,
          awayScore: 1,
        }),
      }),
      env,
    );
    expect(lockedRes.status).toBe(403);

    const batchRes = await worker.fetch(
      new Request("https://worker.test/predictions/batch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Secret": secret,
        },
        body: JSON.stringify({
          roomCode: "FB1907",
          nickname: "Alex",
          deviceId: "dev_pred1",
          items: [
            { matchId: "m-started", homeScore: 2, awayScore: 0 },
            { matchId: "m-open", homeScore: 3, awayScore: 1 },
          ],
        }),
      }),
      env,
    );
    expect(batchRes.status).toBe(200);
    const batchJson = (await batchRes.json()) as {
      ok: boolean;
      syncedCount: number;
      lockedMatchIds: string[];
    };
    expect(batchJson).toEqual({
      ok: true,
      syncedCount: 1,
      lockedMatchIds: ["m-started"],
    });

    const roomRes = await worker.fetch(
      new Request("https://worker.test/rooms/FB1907/predictions", {
        headers: { "X-Device-Id": "dev_pred1" },
      }),
      env,
    );
    expect(roomRes.status).toBe(200);
    const roomJson = (await roomRes.json()) as {
      predictions: Record<string, unknown>[];
    };
    expect(roomJson.predictions).toHaveLength(1);
    expect(roomJson.predictions[0]).toMatchObject({
      nickname: "Alex",
      match_id: "m-open",
      home_score: 3,
      away_score: 1,
      is_me: true,
    });
    expect(roomJson.predictions[0].member_id).toBeTypeOf("string");
    expect(roomJson.predictions[0]).not.toHaveProperty("device_id");
  });
});
