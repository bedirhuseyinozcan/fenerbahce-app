import { fetchAggregatedNews } from "./edgeNews";
import { MatchWatcher } from "./MatchWatcher";
import {
  computeRoomLeaderboard,
  normalizeNickname,
  normalizeRoomCode,
} from "./predictions";
import {
  isValidExpoPushToken,
  sendExpoPushBatch,
  sendNtfyNotification,
} from "./push";
import type {
  DeviceRecord,
  Env,
  FinishedMatchScore,
  PredictionRecord,
  WatchTargetMeta,
} from "./types";

export { MatchWatcher };

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Device-Secret, X-Device-Id",
};

const LEGACY_SHARED_NTFY_TOPIC = "fenerbahce-canli-1907";
const NTFY_TOPIC_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;
const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;

const ALLOWED_PROXY_HOSTS = new Set([
  "site.api.espn.com",
  "site.web.api.espn.com",
  "api-live.euroleague.net",
  "live.euroleague.net",
  "miniappapi.tbf.org.tr",
  "tvf.org.tr",
  "www.thesportsdb.com",
  "api.open-meteo.com",
  "tr.wikipedia.org",
  "www.aspor.com.tr",
  "www.ntvspor.net",
  "www.hurriyet.com.tr",
  "www.haberturk.com",
  "www.cnnturk.com",
  "www.aa.com.tr",
  "www.fotomac.com.tr",
]);

function getDefaultEdgeCache(): Cache | null {
  try {
    return (caches as unknown as { default?: Cache }).default ?? null;
  } catch {
    return null;
  }
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function verifyOrBindDeviceSecret(
  env: Env,
  deviceId: string,
  secret: string | null,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const trimmedSecret = String(secret || "").trim();
  if (trimmedSecret.length < 16) {
    return {
      ok: false,
      status: 401,
      error: "Geçerli X-Device-Secret başlığı gerekli.",
    };
  }

  const secretHash = await sha256Hex(trimmedSecret);
  const existing = await env.DB.prepare(
    "SELECT secret_hash FROM device_auth WHERE device_id = ?",
  )
    .bind(deviceId)
    .first<{ secret_hash: string }>();

  if (!existing) {
    await env.DB.prepare(
      "INSERT INTO device_auth (device_id, secret_hash, updated_at) VALUES (?, ?, ?)",
    )
      .bind(deviceId, secretHash, new Date().toISOString())
      .run();
    return { ok: true };
  }

  if (existing.secret_hash !== secretHash) {
    return {
      ok: false,
      status: 403,
      error: "Cihaz kimlik doğrulaması başarısız.",
    };
  }

  return { ok: true };
}

function getEuroLeagueSeasonCode(now = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return `E${month >= 8 ? year : year - 1}`;
}

const HAS_TZ_REGEX = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const NAIVE_ISO_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/;

interface EuroLeagueDateGame {
  utcDate?: string;
  localDate?: string;
  localTimeZone?: number;
  date?: string;
}

interface EspnScoreboardCompetitor {
  homeAway?: string;
  team?: {
    id?: string | number;
    displayName?: string;
  };
}

interface EspnScoreboardResponse {
  events?: {
    id?: string | number;
    competitions?: {
      date?: string;
      status?: { type?: { state?: string } };
      competitors?: EspnScoreboardCompetitor[];
    }[];
  }[];
}

interface EuroLeagueGamesListResponse {
  data?: (EuroLeagueDateGame & {
    gameCode?: number;
    gameStatus?: string;
    status?: string;
    played?: boolean;
    local?: { score?: number; club?: { code?: string; name?: string } };
    road?: { score?: number; club?: { code?: string; name?: string } };
  })[];
}

interface RegisterDeviceBody {
  deviceId?: unknown;
  expoPushToken?: unknown;
  ntfyTopic?: unknown;
  prefs?: unknown;
}

interface TestPushBody {
  deviceId?: unknown;
}

interface SinglePredictionBody {
  roomCode?: string;
  nickname?: string;
  deviceId?: unknown;
  matchId?: unknown;
  homeScore?: unknown;
  awayScore?: unknown;
}

interface BatchPredictionBody {
  roomCode?: string;
  nickname?: string;
  deviceId?: unknown;
  items?: unknown;
}

interface LeaderboardPostBody {
  finishedMatches?: FinishedMatchScore[];
}

function resolveEuroLeagueUtcDate(
  game: EuroLeagueDateGame | null | undefined,
): string | undefined {
  if (!game) return undefined;
  if (typeof game.utcDate === "string" && game.utcDate.trim()) {
    const raw = game.utcDate.trim();
    const normalized = HAS_TZ_REGEX.test(raw) ? raw : `${raw}Z`;
    if (!Number.isNaN(Date.parse(normalized))) return normalized;
  }
  if (
    typeof game.localDate === "string" &&
    game.localDate.trim() &&
    typeof game.localTimeZone === "number" &&
    Number.isFinite(game.localTimeZone)
  ) {
    const raw = game.localDate.trim();
    if (HAS_TZ_REGEX.test(raw) && !Number.isNaN(Date.parse(raw))) return raw;
    const m = raw.match(NAIVE_ISO_REGEX);
    if (m) {
      const utcMs =
        Date.UTC(
          parseInt(m[1], 10),
          parseInt(m[2], 10) - 1,
          parseInt(m[3], 10),
          parseInt(m[4], 10),
          parseInt(m[5], 10),
          parseInt(m[6] || "0", 10),
        ) -
        game.localTimeZone * 3_600_000;
      return new Date(utcMs).toISOString();
    }
  }
  if (typeof game.date === "string" && game.date.trim()) {
    const raw = game.date.trim();
    if (HAS_TZ_REGEX.test(raw) && !Number.isNaN(Date.parse(raw))) return raw;
    const m = raw.match(NAIVE_ISO_REGEX);
    if (m) {
      const guessUtcMs = Date.UTC(
        parseInt(m[1], 10),
        parseInt(m[2], 10) - 1,
        parseInt(m[3], 10),
        parseInt(m[4], 10),
        parseInt(m[5], 10),
        parseInt(m[6] || "0", 10),
      );
      try {
        const parts = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Europe/Madrid",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hourCycle: "h23",
        }).formatToParts(new Date(guessUtcMs));
        const getPart = (t: string) =>
          parseInt(parts.find((p) => p.type === t)?.value || "0", 10);
        const h = getPart("hour") === 24 ? 0 : getPart("hour");
        const madridAsUtc = Date.UTC(
          getPart("year"),
          getPart("month") - 1,
          getPart("day"),
          h,
          getPart("minute"),
          getPart("second"),
        );
        return new Date(guessUtcMs - (madridAsUtc - guessUtcMs)).toISOString();
      } catch {
        return new Date(guessUtcMs - 3_600_000).toISOString();
      }
    }
  }
  return undefined;
}

async function discoverActiveMatches(): Promise<WatchTargetMeta[]> {
  const targets: WatchTargetMeta[] = [];
  const nowMs = Date.now();
  const windowMs = 90 * 60 * 1000;

  const leagues = [
    "tur.1",
    "uefa.champions",
    "uefa.europa",
    "uefa.europa.conf",
  ];
  await Promise.all(
    leagues.map(async (slug) => {
      const seen = new Set<string>();
      const ep = `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard`;
      try {
        const res = await fetch(ep, {
          headers: { "User-Agent": "Fenerbahce1907App/1.1" },
        });
        if (!res.ok) return;
        const json = (await res.json()) as EspnScoreboardResponse;
        const events = Array.isArray(json.events) ? json.events : [];
        for (const ev of events) {
          const matchId = String(ev.id || "");
          if (!matchId || seen.has(matchId)) continue;
          const comp = ev.competitions?.[0];
          if (!comp) continue;
          const hasFb = (comp.competitors || []).some(
            (c) =>
              String(c.team?.id) === "436" ||
              String(c.team?.displayName || "")
                .toLowerCase()
                .includes("fenerbah"),
          );
          if (!hasFb) continue;
          const state = comp.status?.type?.state;
          const startMs = comp.date ? new Date(comp.date).getTime() : NaN;
          const homeTeam =
            comp.competitors?.find((c) => c.homeAway === "home")?.team
              ?.displayName || "";
          const awayTeam =
            comp.competitors?.find((c) => c.homeAway === "away")?.team
              ?.displayName || "";

          if (
            state === "in" ||
            (state === "pre" &&
              !Number.isNaN(startMs) &&
              startMs - nowMs <= windowMs &&
              startMs - nowMs >= -windowMs * 3)
          ) {
            seen.add(matchId);
            targets.push({
              matchId,
              branch: "Futbol",
              leagueSlug: slug,
              homeTeam,
              awayTeam,
              kickoffMs: Number.isNaN(startMs) ? undefined : startMs,
            });
          }
        }
      } catch {}
    }),
  );

  try {
    const seasonCode = getEuroLeagueSeasonCode();
    const res = await fetch(
      `https://api-live.euroleague.net/v2/competitions/E/seasons/${seasonCode}/games`,
    );
    if (res.ok) {
      const json = (await res.json()) as EuroLeagueGamesListResponse;
      const games = Array.isArray(json.data) ? json.data : [];
      for (const g of games) {
        if (g.local?.club?.code !== "ULK" && g.road?.club?.code !== "ULK") {
          continue;
        }
        const gameState = String(g.gameStatus || g.status || "").toLowerCase();
        const isLive =
          gameState === "live" ||
          gameState === "playing" ||
          (!g.played &&
            ((g.local?.score ?? 0) > 0 || (g.road?.score ?? 0) > 0));
        const isoDate = resolveEuroLeagueUtcDate(g);
        const startMs = isoDate ? new Date(isoDate).getTime() : NaN;
        if (
          isLive ||
          (!g.played &&
            !Number.isNaN(startMs) &&
            startMs - nowMs <= windowMs &&
            startMs - nowMs >= -windowMs * 3)
        ) {
          targets.push({
            matchId: `el-${g.gameCode}`,
            branch: "Basketbol",
            seasonCode,
            homeTeam: g.local?.club?.name || undefined,
            awayTeam: g.road?.club?.name || undefined,
            kickoffMs: Number.isNaN(startMs) ? undefined : startMs,
          });
        }
      }
    }
  } catch {}

  return targets;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({
        ok: true,
        service: "fenerbahce-match-engine",
        timestamp: new Date().toISOString(),
      });
    }

    if (request.method === "GET" && url.pathname === "/v1/news") {
      const edgeCache = getDefaultEdgeCache();
      const cacheKey = new Request("https://edge-cache.internal/v1/news");
      if (edgeCache) {
        const cached = await edgeCache.match(cacheKey);
        if (cached) return cached;
      }

      const news = await fetchAggregatedNews();
      const res = new Response(
        JSON.stringify({
          ok: true,
          news,
          fetchedAt: new Date().toISOString(),
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=180",
            ...CORS_HEADERS,
          },
        },
      );
      if (edgeCache && news.length > 0) {
        await edgeCache.put(cacheKey, res.clone()).catch(() => {});
      }
      return res;
    }

    if (request.method === "GET" && url.pathname === "/v1/proxy") {
      const rawTarget = url.searchParams.get("url") || "";
      let targetUrl: URL;
      try {
        targetUrl = new URL(rawTarget);
      } catch {
        return jsonResponse({ ok: false, error: "Geçersiz URL." }, 400);
      }

      if (
        targetUrl.protocol !== "https:" ||
        !ALLOWED_PROXY_HOSTS.has(targetUrl.hostname)
      ) {
        return jsonResponse(
          { ok: false, error: "Bu host için proxy izni yok." },
          403,
        );
      }

      const rawTtl = parseInt(url.searchParams.get("ttl") || "60", 10);
      const ttl = Number.isFinite(rawTtl)
        ? Math.min(300, Math.max(15, rawTtl))
        : 60;

      const edgeCache = getDefaultEdgeCache();
      const cacheKey = new Request(
        `https://edge-cache.internal/v1/proxy?url=${encodeURIComponent(targetUrl.toString())}`,
      );
      if (edgeCache) {
        const cached = await edgeCache.match(cacheKey);
        if (cached) return cached;
      }

      try {
        const upstream = await fetch(targetUrl.toString(), {
          headers: { "User-Agent": "Fenerbahce1907App/1.1" },
        });
        if (!upstream.ok) {
          return jsonResponse(
            { ok: false, error: `Upstream HTTP ${upstream.status}` },
            upstream.status,
          );
        }

        const finalHost = new URL(upstream.url || targetUrl.toString()).hostname;
        if (!ALLOWED_PROXY_HOSTS.has(finalHost)) {
          return jsonResponse(
            { ok: false, error: "Yönlendirilen host izinli değil." },
            403,
          );
        }

        const bodyBuf = await upstream.arrayBuffer();
        const contentType =
          upstream.headers.get("Content-Type") || "application/json; charset=utf-8";
        const proxyRes = new Response(bodyBuf, {
          status: 200,
          headers: {
            "Content-Type": contentType,
            "Cache-Control": `public, max-age=${ttl}`,
            ...CORS_HEADERS,
          },
        });
        if (edgeCache) {
          await edgeCache.put(cacheKey, proxyRes.clone()).catch(() => {});
        }
        return proxyRes;
      } catch {
        return jsonResponse(
          { ok: false, error: "Upstream erişim hatası." },
          502,
        );
      }
    }

    if (request.method === "GET" && url.pathname === "/live") {
      const [{ results: recentEvents }, deliveriesRes] = await Promise.all([
        env.DB.prepare(
          "SELECT event_key, match_id, branch, event_type, title, message, created_at FROM match_events_log ORDER BY created_at DESC LIMIT 30",
        ).all(),
        env.DB.prepare(
          "SELECT match_id, event_type, expo_sent, expo_ok, expo_err, ntfy_sent, last_error, created_at FROM push_delivery_log ORDER BY created_at DESC LIMIT 15",
        )
          .all()
          .catch(() => ({ results: [] })),
      ]);
      return jsonResponse({
        ok: true,
        recentEvents: recentEvents || [],
        recentDeliveries: deliveriesRes?.results || [],
      });
    }

    if (request.method === "POST" && url.pathname === "/devices/register") {
      try {
        const body = (await request.json()) as RegisterDeviceBody;
        const deviceId = String(body?.deviceId || "").trim();
        if (!DEVICE_ID_REGEX.test(deviceId)) {
          return jsonResponse(
            { ok: false, error: "Geçersiz deviceId formatı." },
            400,
          );
        }

        const auth = await verifyOrBindDeviceSecret(
          env,
          deviceId,
          request.headers.get("X-Device-Secret"),
        );
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status);
        }

        const rawToken =
          typeof body?.expoPushToken === "string"
            ? body.expoPushToken.trim()
            : "";
        if (rawToken && !isValidExpoPushToken(rawToken)) {
          return jsonResponse(
            { ok: false, error: "Geçersiz Expo Push Token formatı." },
            400,
          );
        }
        const expoPushToken = rawToken || null;

        const rawNtfy =
          typeof body?.ntfyTopic === "string" ? body.ntfyTopic.trim() : "";
        const ntfyTopic =
          rawNtfy &&
          rawNtfy !== LEGACY_SHARED_NTFY_TOPIC &&
          NTFY_TOPIC_REGEX.test(rawNtfy)
            ? rawNtfy
            : null;

        const prefsJson = JSON.stringify(body?.prefs || {});
        if (prefsJson.length > 4096) {
          return jsonResponse(
            { ok: false, error: "prefs alanı çok büyük." },
            400,
          );
        }

        await env.DB.prepare(
          `INSERT INTO devices (device_id, expo_push_token, ntfy_topic, prefs_json, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(device_id) DO UPDATE SET
             expo_push_token = COALESCE(excluded.expo_push_token, devices.expo_push_token),
             ntfy_topic = excluded.ntfy_topic,
             prefs_json = excluded.prefs_json,
             updated_at = excluded.updated_at`,
        )
          .bind(
            deviceId,
            expoPushToken,
            ntfyTopic,
            prefsJson,
            new Date().toISOString(),
          )
          .run();

        const saved = await env.DB.prepare(
          "SELECT expo_push_token, ntfy_topic FROM devices WHERE device_id = ?",
        )
          .bind(deviceId)
          .first<{ expo_push_token: string | null; ntfy_topic: string | null }>();

        return jsonResponse({
          ok: true,
          deviceId,
          hasExpoPushToken: Boolean(saved?.expo_push_token),
          hasNtfyTopic: Boolean(saved?.ntfy_topic),
        });
      } catch {
        return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
      }
    }

    if (request.method === "GET" && url.pathname.startsWith("/devices/")) {
      const deviceId = decodeURIComponent(
        url.pathname.replace("/devices/", ""),
      ).trim();
      if (!DEVICE_ID_REGEX.test(deviceId)) {
        return jsonResponse({ ok: false, error: "Invalid deviceId" }, 400);
      }

      const auth = await verifyOrBindDeviceSecret(
        env,
        deviceId,
        request.headers.get("X-Device-Secret"),
      );
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status);
      }

      const row = await env.DB.prepare(
        "SELECT device_id, expo_push_token, ntfy_topic, updated_at FROM devices WHERE device_id = ?",
      )
        .bind(deviceId)
        .first<DeviceRecord>();

      if (!row) {
        return jsonResponse({ ok: false, error: "Device not found" }, 404);
      }
      return jsonResponse({
        ok: true,
        device: {
          deviceId: row.device_id,
          hasExpoPushToken: Boolean(row.expo_push_token),
          tokenPreview: row.expo_push_token
            ? `${row.expo_push_token.slice(0, 24)}...`
            : null,
          hasNtfyTopic: Boolean(row.ntfy_topic),
          updatedAt: row.updated_at,
        },
      });
    }

    if (request.method === "POST" && url.pathname === "/devices/test-push") {
      try {
        const body = (await request.json()) as TestPushBody;
        const deviceId = String(body?.deviceId || "").trim();
        if (!DEVICE_ID_REGEX.test(deviceId)) {
          return jsonResponse(
            { ok: false, error: "Geçersiz deviceId." },
            400,
          );
        }

        const auth = await verifyOrBindDeviceSecret(
          env,
          deviceId,
          request.headers.get("X-Device-Secret"),
        );
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status);
        }

        const row = await env.DB.prepare(
          "SELECT expo_push_token, ntfy_topic FROM devices WHERE device_id = ?",
        )
          .bind(deviceId)
          .first<{ expo_push_token: string | null; ntfy_topic: string | null }>();

        if (!row) {
          return jsonResponse(
            { ok: false, error: "Önce Tercihleri Eşitle ile cihazı kaydet." },
            404,
          );
        }

        const testEvt = {
          matchId: "test",
          title: "⚽ GOOOL! Fenerbahçe 2 - 1 (Canlı Motor Testi)",
          message: "Worker → Telefon push teslimat hattı sorunsuz çalışıyor!",
          tags: "soccer,yellow_heart,blue_heart",
          type: "goal" as const,
        };

        const [expoSummary, ntfyOk] = await Promise.all([
          row.expo_push_token
            ? sendExpoPushBatch([row.expo_push_token], testEvt)
            : Promise.resolve({
                attempted: 0,
                ok: 0,
                failed: 0,
                errors: [] as string[],
                unregisteredTokens: [] as string[],
              }),
          row.ntfy_topic
            ? sendNtfyNotification(row.ntfy_topic, testEvt)
            : Promise.resolve(false),
        ]);

        if (expoSummary.unregisteredTokens.length > 0) {
          await env.DB.prepare(
            "UPDATE devices SET expo_push_token = NULL WHERE device_id = ?",
          )
            .bind(deviceId)
            .run()
            .catch(() => {});
        }

        return jsonResponse({
          ok: true,
          expo: {
            attempted: expoSummary.attempted,
            ok: expoSummary.ok,
            failed: expoSummary.failed,
            errors: expoSummary.errors,
          },
          ntfy: {
            attempted: Boolean(row.ntfy_topic),
            ok: ntfyOk,
          },
        });
      } catch {
        return jsonResponse({ ok: false, error: "Invalid request" }, 400);
      }
    }

    if (request.method === "POST" && url.pathname === "/predictions") {
      try {
        const body = (await request.json()) as SinglePredictionBody;
        const roomCode = normalizeRoomCode(body?.roomCode || "");
        const nickname = normalizeNickname(body?.nickname || "");
        const deviceId = String(body?.deviceId || "").trim();
        const matchId = String(body?.matchId || "").trim();
        const homeScore = Number(body?.homeScore);
        const awayScore = Number(body?.awayScore);

        if (!roomCode) {
          return jsonResponse(
            { ok: false, error: "Geçerli oda kodu gerekli (en az 3 karakter)." },
            400,
          );
        }
        if (!nickname) {
          return jsonResponse(
            { ok: false, error: "Geçerli takma ad gerekli (en az 2 karakter)." },
            400,
          );
        }
        if (!DEVICE_ID_REGEX.test(deviceId) || !matchId || matchId.length > 64) {
          return jsonResponse(
            { ok: false, error: "Geçerli deviceId ve matchId zorunludur." },
            400,
          );
        }

        const auth = await verifyOrBindDeviceSecret(
          env,
          deviceId,
          request.headers.get("X-Device-Secret"),
        );
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status);
        }

        if (
          !Number.isInteger(homeScore) ||
          !Number.isInteger(awayScore) ||
          homeScore < 0 ||
          awayScore < 0 ||
          homeScore > 200 ||
          awayScore > 200
        ) {
          return jsonResponse(
            { ok: false, error: "Skorlar 0-200 arasında tam sayı olmalıdır." },
            400,
          );
        }

        const matchRow = await env.DB.prepare(
          "SELECT kickoff_ms, state FROM match_schedule_cache WHERE match_id = ?",
        )
          .bind(matchId)
          .first<{ kickoff_ms: number; state: string }>()
          .catch(() => null);

        if (
          matchRow &&
          (matchRow.state === "in" ||
            matchRow.state === "post" ||
            (matchRow.kickoff_ms > 0 && Date.now() >= matchRow.kickoff_ms))
        ) {
          return jsonResponse(
            {
              ok: false,
              error: "Maç başladığı için skor tahmini kilitlendi.",
            },
            403,
          );
        }

        const createdAt = new Date().toISOString();
        await env.DB.prepare(
          `INSERT INTO predictions (room_code, device_id, nickname, match_id, home_score, away_score, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(room_code, device_id, match_id) DO UPDATE SET
             nickname = excluded.nickname,
             home_score = excluded.home_score,
             away_score = excluded.away_score,
             created_at = excluded.created_at`,
        )
          .bind(
            roomCode,
            deviceId,
            nickname,
            matchId,
            homeScore,
            awayScore,
            createdAt,
          )
          .run();

        return jsonResponse({
          ok: true,
          roomCode,
          matchId,
          homeScore,
          awayScore,
        });
      } catch {
        return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
      }
    }

    if (request.method === "POST" && url.pathname === "/predictions/batch") {
      try {
        const body = (await request.json()) as BatchPredictionBody;
        const roomCode = normalizeRoomCode(body?.roomCode || "");
        const nickname = normalizeNickname(body?.nickname || "");
        const deviceId = String(body?.deviceId || "").trim();
        const items: unknown[] = Array.isArray(body?.items)
          ? body.items.slice(0, 50)
          : [];

        if (!roomCode) {
          return jsonResponse(
            { ok: false, error: "Geçerli oda kodu gerekli (en az 3 karakter)." },
            400,
          );
        }
        if (!nickname) {
          return jsonResponse(
            { ok: false, error: "Geçerli takma ad gerekli (en az 2 karakter)." },
            400,
          );
        }
        if (!DEVICE_ID_REGEX.test(deviceId)) {
          return jsonResponse(
            { ok: false, error: "Geçerli deviceId zorunludur." },
            400,
          );
        }

        const auth = await verifyOrBindDeviceSecret(
          env,
          deviceId,
          request.headers.get("X-Device-Secret"),
        );
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status);
        }

        if (items.length === 0) {
          return jsonResponse({
            ok: true,
            syncedCount: 0,
            lockedMatchIds: [],
          });
        }

        const { results: schedRows } = await env.DB.prepare(
          "SELECT match_id, kickoff_ms, state FROM match_schedule_cache",
        )
          .all<{ match_id: string; kickoff_ms: number; state: string }>()
          .catch(() => ({ results: [] }));
        const schedMap = new Map<string, { kickoff_ms: number; state: string }>();
        for (const r of schedRows || []) {
          schedMap.set(r.match_id, {
            kickoff_ms: r.kickoff_ms,
            state: r.state,
          });
        }

        const nowMs = Date.now();
        const createdAt = new Date(nowMs).toISOString();
        const statements: D1PreparedStatement[] = [];
        const lockedMatchIds: string[] = [];

        for (const rawItem of items) {
          if (!rawItem || typeof rawItem !== "object") continue;
          const item = rawItem as {
            matchId?: unknown;
            homeScore?: unknown;
            awayScore?: unknown;
          };
          const matchId = String(item.matchId || "").trim();
          const homeScore = Number(item.homeScore);
          const awayScore = Number(item.awayScore);

          if (
            !matchId ||
            matchId.length > 64 ||
            !Number.isInteger(homeScore) ||
            !Number.isInteger(awayScore) ||
            homeScore < 0 ||
            awayScore < 0 ||
            homeScore > 200 ||
            awayScore > 200
          ) {
            continue;
          }

          const sched = schedMap.get(matchId);
          if (
            sched &&
            (sched.state === "in" ||
              sched.state === "post" ||
              (sched.kickoff_ms > 0 && nowMs >= sched.kickoff_ms))
          ) {
            lockedMatchIds.push(matchId);
            continue;
          }

          statements.push(
            env.DB.prepare(
              `INSERT INTO predictions (room_code, device_id, nickname, match_id, home_score, away_score, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(room_code, device_id, match_id) DO UPDATE SET
                 nickname = excluded.nickname,
                 home_score = excluded.home_score,
                 away_score = excluded.away_score,
                 created_at = excluded.created_at`,
            ).bind(
              roomCode,
              deviceId,
              nickname,
              matchId,
              homeScore,
              awayScore,
              createdAt,
            ),
          );
        }

        if (statements.length > 0) {
          await env.DB.batch(statements);
        }

        return jsonResponse({
          ok: true,
          syncedCount: statements.length,
          lockedMatchIds,
        });
      } catch {
        return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
      }
    }

    const roomPredsMatch = url.pathname.match(/^\/rooms\/([^/]+)\/predictions$/);
    if (request.method === "GET" && roomPredsMatch) {
      const roomCode = normalizeRoomCode(decodeURIComponent(roomPredsMatch[1]));
      if (!roomCode) {
        return jsonResponse({ ok: false, error: "Invalid room code" }, 400);
      }
      const viewerDeviceId = String(
        request.headers.get("X-Device-Id") || "",
      ).trim();
      const matchIdFilter = url.searchParams.get("matchId");
      const query = matchIdFilter
        ? env.DB.prepare(
            "SELECT room_code, device_id, nickname, match_id, home_score, away_score, created_at FROM predictions WHERE room_code = ? AND match_id = ? ORDER BY created_at DESC LIMIT 2000",
          ).bind(roomCode, matchIdFilter)
        : env.DB.prepare(
            "SELECT room_code, device_id, nickname, match_id, home_score, away_score, created_at FROM predictions WHERE room_code = ? ORDER BY created_at DESC LIMIT 2000",
          ).bind(roomCode);

      const { results } = await query.all<PredictionRecord>();
      const safePredictions = await Promise.all(
        (results || []).map(async (r) => ({
          room_code: r.room_code,
          member_id: (await sha256Hex(`${roomCode}:${r.device_id}`)).slice(
            0,
            16,
          ),
          is_me: Boolean(viewerDeviceId && r.device_id === viewerDeviceId),
          nickname: r.nickname,
          match_id: r.match_id,
          home_score: r.home_score,
          away_score: r.away_score,
          created_at: r.created_at,
        })),
      );

      return jsonResponse({
        ok: true,
        roomCode,
        predictions: safePredictions,
      });
    }

    const roomBoardMatch = url.pathname.match(/^\/rooms\/([^/]+)\/leaderboard$/);
    if (
      (request.method === "GET" || request.method === "POST") &&
      roomBoardMatch
    ) {
      const roomCode = normalizeRoomCode(decodeURIComponent(roomBoardMatch[1]));
      if (!roomCode) {
        return jsonResponse({ ok: false, error: "Invalid room code" }, 400);
      }

      const { results } = await env.DB.prepare(
        "SELECT room_code, device_id, nickname, match_id, home_score, away_score, created_at FROM predictions WHERE room_code = ? ORDER BY created_at DESC LIMIT 2000",
      )
        .bind(roomCode)
        .all<PredictionRecord>();

      const rows = results || [];
      const memberCount = new Set(rows.map((r) => r.device_id)).size;

      const anonymize = async (list: PredictionRecord[]) =>
        Promise.all(
          list.map(async (r) => ({
            room_code: r.room_code,
            member_id: (await sha256Hex(`${roomCode}:${r.device_id}`)).slice(
              0,
              16,
            ),
            nickname: r.nickname,
            match_id: r.match_id,
            home_score: r.home_score,
            away_score: r.away_score,
            created_at: r.created_at,
          })),
        );

      if (request.method === "POST") {
        let finishedMatches: FinishedMatchScore[] = [];
        try {
          const body = (await request.json()) as LeaderboardPostBody;
          if (Array.isArray(body?.finishedMatches)) {
            finishedMatches = body.finishedMatches;
          }
        } catch {
          finishedMatches = [];
        }
        const rawLeaderboard = computeRoomLeaderboard(rows, finishedMatches);
        const leaderboard = await Promise.all(
          rawLeaderboard.map(async ({ deviceId, ...rest }) => ({
            memberId: (await sha256Hex(`${roomCode}:${deviceId}`)).slice(0, 16),
            ...rest,
          })),
        );
        return jsonResponse({
          ok: true,
          roomCode,
          leaderboard,
          predictions: await anonymize(rows),
          memberCount,
        });
      }

      return jsonResponse({
        ok: true,
        roomCode,
        predictions: await anonymize(rows),
        memberCount,
      });
    }

    return jsonResponse({ ok: false, error: "Not found" }, 404);
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const activeTargets = await discoverActiveMatches();
    await Promise.all(
      activeTargets.map(async (meta) => {
        if (meta.kickoffMs) {
          await env.DB.prepare(
            `INSERT INTO match_schedule_cache (match_id, branch, kickoff_ms, state, updated_at)
             VALUES (?, ?, ?, 'pre', ?)
             ON CONFLICT(match_id) DO UPDATE SET
               kickoff_ms = excluded.kickoff_ms,
               updated_at = excluded.updated_at`,
          )
            .bind(
              meta.matchId,
              meta.branch,
              meta.kickoffMs,
              new Date().toISOString(),
            )
            .run()
            .catch(() => {});
        }
        const id = env.MATCH_WATCHER.idFromName(meta.matchId);
        const stub = env.MATCH_WATCHER.get(id);
        await stub.watchMatch(meta);
      }),
    );
  },
};
