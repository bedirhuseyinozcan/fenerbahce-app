import { DurableObject } from "cloudflare:workers";
import { diffEuroLeagueSnapshot, diffFootballSnapshot } from "./matchDiff";
import { broadcastEventToSubscribers } from "./push";
import type {
  DiffNotificationEvent,
  Env,
  EuroLeagueSnapshot,
  FootballSnapshot,
  WatchTargetMeta,
} from "./types";

function getEuroLeagueSeasonCode(now = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return `E${month >= 8 ? year : year - 1}`;
}

interface EspnSummaryCompetitor {
  homeAway?: string;
  score?: string | number | { displayValue?: string | number };
  team?: { displayName?: string };
}

interface EspnSummaryKeyEvent {
  id?: string | number;
  type?: { text?: string };
  clock?: { displayValue?: string };
  participants?: {
    athlete?: string | { displayName?: string };
    displayName?: string;
  }[];
}

interface EspnSummaryResponse {
  header?: {
    competitions?: {
      competitors?: EspnSummaryCompetitor[];
      status?: {
        displayClock?: string;
        type?: { state?: string; shortDetail?: string };
      };
    }[];
  };
  keyEvents?: EspnSummaryKeyEvent[];
}

interface EuroLeagueHeaderResponse {
  Live?: boolean;
  ScoreA?: string | number;
  ScoreB?: string | number;
  GameTime?: string | number;
  Quarter?: string | number;
  RemainingPartialTime?: string;
  CodeTeamA?: string;
  CodeTeamB?: string;
  TeamA?: string;
  TeamB?: string;
  [key: string]: unknown;
}

interface EuroLeagueGameRaw {
  gameCode?: number;
  gameStatus?: string;
  status?: string;
  played?: boolean;
  local?: {
    score?: number;
    club?: { code?: string; name?: string };
    partials?: Record<string, number | undefined>;
  };
  road?: {
    score?: number;
    club?: { code?: string; name?: string };
    partials?: Record<string, number | undefined>;
  };
}

interface EuroLeagueGamesResponse {
  data?: EuroLeagueGameRaw[];
}

async function fetchJsonFresh<T = unknown>(url: string): Promise<T | null> {
  const candidates = url.includes("://site.api.espn.com/")
    ? [url, url.replace("://site.api.espn.com/", "://site.web.api.espn.com/")]
    : [url];

  for (const target of candidates) {
    try {
      const res = await fetch(target, {
        headers: {
          "User-Agent": "Fenerbahce1907App/1.1",
          "Cache-Control": "no-cache",
        },
      });
      if (res.ok) {
        return (await res.json().catch(() => null)) as T | null;
      }
    } catch {}
  }
  return null;
}

export class MatchWatcher extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS watcher_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          meta_json TEXT NOT NULL,
          snapshot_json TEXT,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sent_events (
          event_key TEXT PRIMARY KEY,
          sent_at TEXT NOT NULL
        );
      `);
    });
  }

  async watchMatch(meta: WatchTargetMeta): Promise<void> {
    const existing = this.getStateRow();
    const enrichedMeta: WatchTargetMeta = {
      ...existing?.meta,
      ...meta,
      watchedSinceMs:
        existing?.meta?.watchedSinceMs ?? meta.watchedSinceMs ?? Date.now(),
    };

    this.ctx.storage.sql.exec(
      `INSERT INTO watcher_state (id, meta_json, updated_at)
       VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET meta_json = excluded.meta_json, updated_at = excluded.updated_at`,
      JSON.stringify(enrichedMeta),
      new Date().toISOString(),
    );

    const existingAlarm = await this.ctx.storage.getAlarm();
    if (existingAlarm === null) {
      await this.ctx.storage.setAlarm(Date.now() + 1000);
    }
  }

  private getStateRow(): {
    meta: WatchTargetMeta;
    snapshot: FootballSnapshot | EuroLeagueSnapshot | null;
  } | null {
    const rows = this.ctx.storage.sql
      .exec<{ meta_json: string; snapshot_json: string | null }>(
        "SELECT meta_json, snapshot_json FROM watcher_state WHERE id = 1",
      )
      .toArray();

    if (rows.length === 0) return null;
    const meta = JSON.parse(rows[0].meta_json) as WatchTargetMeta;
    const snapshot = rows[0].snapshot_json
      ? JSON.parse(rows[0].snapshot_json)
      : null;
    return { meta, snapshot };
  }

  private saveSnapshot(snapshot: FootballSnapshot | EuroLeagueSnapshot): void {
    this.ctx.storage.sql.exec(
      "UPDATE watcher_state SET snapshot_json = ?, updated_at = ? WHERE id = 1",
      JSON.stringify(snapshot),
      new Date().toISOString(),
    );
  }

  private hasSentEvent(eventKey: string): boolean {
    const rows = this.ctx.storage.sql
      .exec<{ event_key: string }>(
        "SELECT event_key FROM sent_events WHERE event_key = ?",
        eventKey,
      )
      .toArray();
    return rows.length > 0;
  }

  private markEventSent(evt: DiffNotificationEvent): void {
    this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO sent_events (event_key, sent_at) VALUES (?, ?)",
      evt.eventKey,
      new Date().toISOString(),
    );
  }

  private async fetchFootballSnapshot(
    meta: WatchTargetMeta,
  ): Promise<FootballSnapshot | null> {
    const slug = meta.leagueSlug || "tur.1";
    const cacheBust = Math.floor(Date.now() / 10_000);
    const data = await fetchJsonFresh<EspnSummaryResponse>(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/summary?event=${meta.matchId}&_t=${cacheBust}`,
    );
    if (!data) return null;
    const comp = data.header?.competitions?.[0];
    if (!comp) return null;

    const home = comp.competitors?.find((c) => c.homeAway === "home");
    const away = comp.competitors?.find((c) => c.homeAway === "away");
    if (!home || !away) return null;

    const stateRaw = comp.status?.type?.state;
    const state: "pre" | "in" | "post" =
      stateRaw === "in" ? "in" : stateRaw === "post" ? "post" : "pre";

    const keyEvents = Array.isArray(data.keyEvents) ? data.keyEvents : [];
    const redCardIds: string[] = [];
    let latestGoalScorer: string | undefined;
    let latestGoalEventId: string | undefined;

    for (const k of keyEvents) {
      const typeText = String(k.type?.text || "").toLowerCase();
      if (typeText.includes("red card") || /\bred\b/.test(typeText)) {
        redCardIds.push(
          String(k.id || k.clock?.displayValue || redCardIds.length),
        );
      }
      if (typeText.includes("goal") && !typeText.includes("var")) {
        const p = k.participants?.[0];
        const scorer =
          (typeof p?.athlete === "string"
            ? p.athlete
            : p?.athlete?.displayName) || p?.displayName;
        if (scorer) latestGoalScorer = scorer;
        latestGoalEventId = String(
          k.id || k.clock?.displayValue || latestGoalEventId || "",
        );
      }
    }

    return {
      matchId: meta.matchId,
      homeTeam: home.team?.displayName || meta.homeTeam || "Ev Sahibi",
      awayTeam: away.team?.displayName || meta.awayTeam || "Deplasman",
      state,
      homeScore:
        parseInt(
          String(
            typeof home.score === "object" && home.score !== null
              ? home.score.displayValue ?? "0"
              : home.score ?? "0",
          ),
          10,
        ) || 0,
      awayScore:
        parseInt(
          String(
            typeof away.score === "object" && away.score !== null
              ? away.score.displayValue ?? "0"
              : away.score ?? "0",
          ),
          10,
        ) || 0,
      clock: comp.status?.displayClock || "Canlı",
      shortDetail: comp.status?.type?.shortDetail || "",
      redCardIds,
      latestGoalScorer,
      latestGoalEventId,
    };
  }

  private async fetchEuroLeagueSnapshot(
    meta: WatchTargetMeta,
  ): Promise<EuroLeagueSnapshot | null> {
    const seasonCode = meta.seasonCode || getEuroLeagueSeasonCode();
    const gameCode = parseInt(meta.matchId.replace("el-", ""), 10);
    const cacheBust = Math.floor(Date.now() / 10_000);

    const header = await fetchJsonFresh<EuroLeagueHeaderResponse>(
      `https://live.euroleague.net/api/Header?gamecode=${gameCode}&seasoncode=${seasonCode}&_t=${cacheBust}`,
    );

    let game: EuroLeagueGameRaw | null = null;
    if (!header || !meta.homeTeam || !meta.awayTeam) {
      const gamesJson = await fetchJsonFresh<EuroLeagueGamesResponse>(
        `https://api-live.euroleague.net/v2/competitions/E/seasons/${seasonCode}/games`,
      );
      game = gamesJson?.data?.find((g) => g.gameCode === gameCode) || null;
    }

    if (!game && !header) return null;

    const gameState = String(game?.gameStatus || game?.status || "").toLowerCase();
    const isLive =
      Boolean(header?.Live) ||
      gameState === "live" ||
      gameState === "playing" ||
      (game &&
        !game.played &&
        ((game.local?.score ?? 0) > 0 || (game.road?.score ?? 0) > 0));
    const isPost =
      !isLive &&
      Boolean(
        game?.played ||
          (header?.ScoreA !== undefined &&
            header?.ScoreA !== "" &&
            header?.ScoreB !== undefined &&
            header?.ScoreB !== "" &&
            String(header?.GameTime || "").startsWith("40")),
      );
    const state: "pre" | "in" | "post" = isLive ? "in" : isPost ? "post" : "pre";

    const rawQ = parseInt(String(header?.Quarter ?? "0"), 10) || 0;
    const rem = String(header?.RemainingPartialTime || "").trim();
    const lp = game?.local?.partials || {};
    const rp = game?.road?.partials || {};
    let completedQuarters = 0;
    let lastQuarterScore: string | undefined;

    for (const q of [1, 2, 3, 4]) {
      const isQuarterFinished =
        isPost ||
        rawQ > q ||
        (rawQ === q && (rem === "00:00" || rem === "0:00"));
      if (!isQuarterFinished) continue;

      const lh = Number(header?.[`ScoreQuarter${q}A`] ?? lp[`partials${q}`] ?? 0);
      const ra = Number(header?.[`ScoreQuarter${q}B`] ?? rp[`partials${q}`] ?? 0);
      if (lh > 0 || ra > 0 || isPost || rawQ > q) {
        completedQuarters = q;
        lastQuarterScore = `${q}.Ç: ${lh}-${ra}`;
      }
    }

    const isLocalFb =
      game?.local?.club?.code === "ULK" ||
      header?.CodeTeamA === "ULK" ||
      (meta.homeTeam || "").toLowerCase().includes("fenerbah");
    const isRoadFb =
      game?.road?.club?.code === "ULK" ||
      header?.CodeTeamB === "ULK" ||
      (meta.awayTeam || "").toLowerCase().includes("fenerbah");

    return {
      matchId: meta.matchId,
      homeTeam: isLocalFb
        ? "Fenerbahçe Beko"
        : game?.local?.club?.name ||
          header?.TeamA ||
          meta.homeTeam ||
          "Ev Sahibi",
      awayTeam: isRoadFb
        ? "Fenerbahçe Beko"
        : game?.road?.club?.name ||
          header?.TeamB ||
          meta.awayTeam ||
          "Deplasman",
      state,
      homeScore: Number(
        header?.ScoreA !== undefined && header?.ScoreA !== ""
          ? header.ScoreA
          : game?.local?.score ?? 0,
      ),
      awayScore: Number(
        header?.ScoreB !== undefined && header?.ScoreB !== ""
          ? header.ScoreB
          : game?.road?.score ?? 0,
      ),
      completedQuarters,
      lastQuarterScore,
      currentQuarter: rawQ || undefined,
    };
  }

  async alarm(): Promise<void> {
    const stateRow = this.getStateRow();
    if (!stateRow) return;

    const { meta, snapshot: prevSnapshot } = stateRow;
    let nextState: "pre" | "in" | "post" = prevSnapshot?.state || "pre";
    let events: DiffNotificationEvent[] = [];

    if (meta.branch === "Futbol") {
      const next = await this.fetchFootballSnapshot(meta);
      if (next) {
        nextState = next.state;
        events = diffFootballSnapshot(
          prevSnapshot as FootballSnapshot | null,
          next,
        );
        this.saveSnapshot(next);
      }
    } else {
      const next = await this.fetchEuroLeagueSnapshot(meta);
      if (next) {
        nextState = next.state;
        events = diffEuroLeagueSnapshot(
          prevSnapshot as EuroLeagueSnapshot | null,
          next,
        );
        this.saveSnapshot(next);
      }
    }

    try {
      await this.env.DB.prepare(
        `INSERT INTO match_schedule_cache (match_id, branch, kickoff_ms, state, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(match_id) DO UPDATE SET
           state = excluded.state,
           updated_at = excluded.updated_at`,
      )
        .bind(
          meta.matchId,
          meta.branch,
          meta.kickoffMs || 0,
          nextState,
          new Date().toISOString(),
        )
        .run();
    } catch {}

    for (const evt of events) {
      if (this.hasSentEvent(evt.eventKey)) continue;

      await this.env.DB.prepare(
        `INSERT OR IGNORE INTO match_events_log (event_key, match_id, branch, event_type, title, message, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          evt.eventKey,
          evt.matchId,
          evt.branch,
          evt.type,
          evt.title,
          evt.message,
          new Date().toISOString(),
        )
        .run();

      await broadcastEventToSubscribers(this.env, evt);
      this.markEventSent(evt);
    }

    if (nextState !== "post") {
      const watchedSince = meta.watchedSinceMs || Date.now();
      const elapsedMs = Date.now() - watchedSince;
      const stalePre = nextState !== "in" && elapsedMs > 5 * 60 * 60 * 1000;
      const staleLive = elapsedMs > 8 * 60 * 60 * 1000;
      if (!stalePre && !staleLive) {
        const delayMs = nextState === "in" ? 15_000 : 60_000;
        await this.ctx.storage.setAlarm(Date.now() + delayMs);
      }
    }
  }
}
