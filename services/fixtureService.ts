import {
  parseTbfDailyMatchesJson,
  parseTbfStandingsJson,
  parseTbfTeamMatchesJson,
  pickLatestTbfLeagueSeason,
  TBF_API_BASE,
  TbfCompetitionPrefix,
  TbfLeagueMeta,
} from "@/features/matches/parsers/tbfBasketball";
import {
  parseTvfLeagueFixtureHtml,
  TVF_VOLLEYBALL_LEAGUES,
} from "@/features/matches/parsers/tvfVolleyball";
import { MatchData, MatchStat, MatchStatus } from "@/types";
import {
  EuroLeagueDateFields,
  formatIstanbulDate,
  formatIstanbulTime,
  getEuroLeagueSeasonCode,
  getIstanbulDateKey,
  isSameIstanbulCalendarDay,
  resolveEuroLeagueUtcDate,
} from "@/utils/dateTime";
import { safeFetch, safeFetchJson } from "@/utils/safeFetch";
import { getJson, setJson } from "@/utils/storage";

export {
  formatIstanbulDate,
  formatIstanbulTime,
  getEuroLeagueSeasonCode,
  isSameIstanbulCalendarDay,
  resolveEuroLeagueUtcDate,
};
export type { EuroLeagueDateFields };

const FIXTURES_CACHE_TTL_MS = 30 * 1000;
const PERSISTENT_FIXTURES_KEY = "fb_persisted_live_fixtures_v9";
const ACTIVE_WINDOW_BEFORE_MS = 25 * 60 * 1000;
const ACTIVE_WINDOW_AFTER_MS = 3.5 * 60 * 60 * 1000;

let cachedFixtures: MatchData[] | null = null;
let lastFetchTimestamp = 0;
let inFlightFixturesPromise: Promise<MatchData[]> | null = null;
const lastGoodByBranch = new Map<string, MatchData[]>();
const tvfVolleyballMeta = new Map<
  string,
  { setScores: string[]; setStats: MatchStat[] }
>();
const tbfLeagueMetaCache = new Map<
  TbfCompetitionPrefix,
  { meta: TbfLeagueMeta; teamProcessId: number | null; ts: number }
>();

const TBF_META_TTL_MS = 12 * 60 * 60 * 1000;

export function getCachedTvfVolleyballMeta(
  matchId: string,
): { setScores: string[]; setStats: MatchStat[] } | null {
  return tvfVolleyballMeta.get(matchId) ?? null;
}

function loadPersistedFixtures(): MatchData[] | null {
  const parsed = getJson<MatchData[]>(PERSISTENT_FIXTURES_KEY);
  return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
}

function savePersistedFixtures(list: MatchData[]): void {
  if (!Array.isArray(list) || list.length === 0) return;
  setJson(PERSISTENT_FIXTURES_KEY, list);
}

export function isMatchInActiveWindow(
  rawDate?: string,
  nowMs: number = Date.now(),
): boolean {
  if (!rawDate) return false;
  const startMs = Date.parse(rawDate);
  if (isNaN(startMs)) return false;
  return (
    nowMs >= startMs - ACTIVE_WINDOW_BEFORE_MS &&
    nowMs <= startMs + ACTIVE_WINDOW_AFTER_MS
  );
}

export function isHomeIstanbulMatch(
  match: MatchData | null | undefined,
): boolean {
  if (!match) return false;
  const home = (match.homeTeam || "").toLowerCase();
  const stadium = (match.stadium || "").toLowerCase();
  if (home.includes("fenerbah")) return true;
  return (
    stadium.includes("saracoğlu") ||
    stadium.includes("saracoglu") ||
    stadium.includes("ülker") ||
    stadium.includes("ulker") ||
    stadium.includes("burhan felek") ||
    stadium.includes("kadıköy") ||
    stadium.includes("kadikoy") ||
    stadium.includes("ataşehir") ||
    stadium.includes("atasehir")
  );
}

export function resolveMatchStatus(
  match: Pick<MatchData, "status" | "homeScore" | "awayScore">,
): MatchStatus {
  if (match.status === "live") return "live";
  if (match.status === "finished") return "finished";

  const hasHome =
    match.homeScore !== null &&
    match.homeScore !== undefined &&
    match.homeScore !== "";
  const hasAway =
    match.awayScore !== null &&
    match.awayScore !== undefined &&
    match.awayScore !== "";

  if (hasHome && hasAway) return "finished";
  return "upcoming";
}

export function getCachedFixturesSync(): MatchData[] | null {
  if (cachedFixtures && cachedFixtures.length > 0) return cachedFixtures;
  const persisted = loadPersistedFixtures();
  if (persisted && persisted.length > 0) {
    cachedFixtures = persisted;
    return persisted;
  }
  return null;
}

export function getCachedMatchByIdSync(matchId: string): MatchData | null {
  const list = getCachedFixturesSync();
  if (!list) return null;
  return list.find((m) => m.id === matchId) || null;
}

const ESPN_FOOTBALL_COMPETITIONS: { slug: string; label: string }[] = [
  { slug: "tur.1", label: "Trendyol Süper Lig" },
  { slug: "uefa.champions", label: "UEFA Şampiyonlar Ligi" },
  { slug: "uefa.europa", label: "UEFA Avrupa Ligi" },
  { slug: "uefa.europa.conf", label: "UEFA Konferans Ligi" },
];

function extractEspnScore(c: any): string {
  if (c?.score?.displayValue !== undefined) {
    return String(c.score.displayValue);
  }
  if (typeof c?.score === "number" || typeof c?.score === "string") {
    return String(c.score);
  }
  return "0";
}

function formatEspnRound(
  comp: any,
  compFallback: string,
): string {
  if (comp.round?.displayName) {
    const raw = comp.round.displayName;
    if (/matchday\s*(\d+)/i.test(raw)) {
      return raw.replace(/matchday\s*(\d+)/i, "$1. Hafta");
    }
    if (/round\s*of\s*16/i.test(raw)) return "Son 16 Turu";
    if (/quarter/i.test(raw)) return "Çeyrek Final";
    if (/semi/i.test(raw)) return "Yarı Final";
    if (/final/i.test(raw)) return "Final";
    return raw;
  }
  if (compFallback.includes("UEFA")) return "Lig Aşaması";
  if (comp.notes?.[0]?.headline) return "";
  return "Lig Maçı";
}

function parseEspnEventObject(
  event: any,
  compFallback: string,
  leagueSlug: string,
): MatchData | null {
  const comp = event?.competitions?.[0];
  if (!comp) return null;

  const homeComp = comp.competitors?.find((c: any) => c.homeAway === "home");
  const awayComp = comp.competitors?.find((c: any) => c.homeAway === "away");
  if (!homeComp || !awayComp) return null;

  const homeName = homeComp.team?.displayName || "Ev Sahibi";
  const awayName = awayComp.team?.displayName || "Deplasman";
  const isFBHome = homeName.toLowerCase().includes("fenerbah") || String(homeComp.team?.id) === "436";
  const isFBAway = awayName.toLowerCase().includes("fenerbah") || String(awayComp.team?.id) === "436";
  if (!isFBHome && !isFBAway) return null;

  const state = comp.status?.type?.state;
  const isCompleted = comp.status?.type?.completed === true || state === "post";
  const isLive = state === "in";
  const hasScore = isCompleted || isLive;

  const status: MatchStatus = isLive
    ? "live"
    : isCompleted
      ? "finished"
      : "upcoming";

  const liveClock = isLive
    ? comp.status?.type?.shortDetail || comp.status?.displayClock || "CANLI"
    : undefined;

  const dateObj = new Date(comp.date);
  const dateStr = formatIstanbulDate(dateObj);
  const timeStr = formatIstanbulTime(dateObj);
  const compName = comp.notes?.[0]?.headline || compFallback;
  const roundStr = formatEspnRound(comp, compFallback);

  const homeLogoUrl = isFBHome
    ? "fener.png"
    : homeComp.team?.logo || homeComp.team?.logos?.[0]?.href;
  const awayLogoUrl = isFBAway
    ? "fener.png"
    : awayComp.team?.logo || awayComp.team?.logos?.[0]?.href;

  return {
    id: String(event.id),
    branch: "Futbol",
    competition: compName,
    round: roundStr,
    homeTeam: isFBHome ? "Fenerbahçe" : homeName,
    homeLogo: homeLogoUrl,
    homeScore: hasScore ? extractEspnScore(homeComp) : null,
    awayTeam: isFBAway ? "Fenerbahçe" : awayName,
    awayLogo: awayLogoUrl,
    awayScore: hasScore ? extractEspnScore(awayComp) : null,
    date: dateStr,
    time: timeStr !== "Invalid Date" ? timeStr : "20:00",
    stadium:
      comp.venue?.fullName ||
      (isFBHome
        ? "Ülker Stadyumu Şükrü Saracoğlu Spor Kompleksi"
        : `${homeName} Stadyumu`),
    rawDate: comp.date,
    status,
    liveClock,
    leagueSlug,
  };
}

function mergeMatchPreferringFresh(
  existing: MatchData | undefined,
  incoming: MatchData,
  incomingIsAuthoritative: boolean = false,
): MatchData {
  if (!existing) return incoming;
  if (incomingIsAuthoritative) {
    return {
      ...existing,
      ...incoming,
      homeLogo: incoming.homeLogo || existing.homeLogo,
      awayLogo: incoming.awayLogo || existing.awayLogo,
      stadium: incoming.stadium || existing.stadium,
    };
  }
  const rank = (s?: MatchStatus) => (s === "live" ? 3 : s === "finished" ? 2 : 1);
  if (rank(incoming.status) >= rank(existing.status)) {
    return {
      ...existing,
      ...incoming,
      homeLogo: incoming.homeLogo || existing.homeLogo,
      awayLogo: incoming.awayLogo || existing.awayLogo,
      stadium: incoming.stadium || existing.stadium,
    };
  }
  return existing;
}

export async function resolveTbfLeagueAndTeam(
  prefix: TbfCompetitionPrefix,
): Promise<{ meta: TbfLeagueMeta; teamProcessId: number | null } | null> {
  const cached = tbfLeagueMetaCache.get(prefix);
  if (cached && Date.now() - cached.ts < TBF_META_TTL_MS && cached.teamProcessId) {
    return { meta: cached.meta, teamProcessId: cached.teamProcessId };
  }

  const leaguesJson = await safeFetchJson(
    `${TBF_API_BASE}/League/get-leagues-and-seasons-by-prefix?prefix=${prefix}`,
  );
  const meta = pickLatestTbfLeagueSeason(leaguesJson, prefix);
  if (!meta) return cached ? { meta: cached.meta, teamProcessId: cached.teamProcessId } : null;

  const standingsJson = await safeFetchJson(
    `${TBF_API_BASE}/League/get-standings-table?leagueId=${meta.activityId}&seasonId=${meta.seasonId}`,
  );
  const { fenerbahceTeamProcessId } = parseTbfStandingsJson(
    standingsJson,
    prefix === "kbsl",
  );

  tbfLeagueMetaCache.set(prefix, {
    meta,
    teamProcessId: fenerbahceTeamProcessId,
    ts: Date.now(),
  });
  return { meta, teamProcessId: fenerbahceTeamProcessId };
}

async function fetchFootballFixtures(matchMap: Map<string, MatchData>): Promise<void> {
  try {
    const scheduleFixtureReqs = ESPN_FOOTBALL_COMPETITIONS.map((comp) =>
      safeFetchJson<any>(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${comp.slug}/teams/436/schedule?fixture=true`,
      ).then((data) => ({ data, comp })),
    );
    const scheduleMainReqs = ESPN_FOOTBALL_COMPETITIONS.map((comp) =>
      safeFetchJson<any>(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${comp.slug}/teams/436/schedule`,
      ).then((data) => ({ data, comp })),
    );
    const scoreboardReqs = ESPN_FOOTBALL_COMPETITIONS.map((comp) =>
      safeFetchJson<any>(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${comp.slug}/scoreboard`,
      ).then((data) => ({ data, comp })),
    );

    const [fixtureList, mainList, scoreboardList] = await Promise.all([
      Promise.all(scheduleFixtureReqs),
      Promise.all(scheduleMainReqs),
      Promise.all(scoreboardReqs),
    ]);

    const applyBatch = (
      batch: { data: any; comp: { slug: string; label: string } }[],
      authoritative: boolean,
    ) => {
      for (const { data, comp } of batch) {
        if (!Array.isArray(data?.events)) continue;
        for (const ev of data.events) {
          const parsed = parseEspnEventObject(ev, comp.label, comp.slug);
          if (!parsed) continue;
          matchMap.set(
            parsed.id,
            mergeMatchPreferringFresh(matchMap.get(parsed.id), parsed, authoritative),
          );
        }
      }
    };

    applyBatch(fixtureList, false);
    applyBatch(mainList, false);
    applyBatch(scoreboardList, true);

    const nowMs = Date.now();
    const activeFootball = Array.from(matchMap.values()).filter(
      (m) =>
        m.branch === "Futbol" &&
        (m.status === "live" || isMatchInActiveWindow(m.rawDate, nowMs)),
    );

    if (activeFootball.length > 0) {
      await Promise.all(
        activeFootball.slice(0, 3).map(async (m) => {
          const slug = m.leagueSlug || "tur.1";
          const summary = await safeFetchJson<any>(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/summary?event=${m.id}`,
          );
          const comp = summary?.header?.competitions?.[0];
          if (!comp) return;
          const homeComp = comp.competitors?.find((c: any) => c.homeAway === "home");
          const awayComp = comp.competitors?.find((c: any) => c.homeAway === "away");
          if (!homeComp || !awayComp) return;

          const state = comp.status?.type?.state;
          const isLive = state === "in";
          const isCompleted = comp.status?.type?.completed === true || state === "post";
          const hasScore = isLive || isCompleted;
          const status: MatchStatus = isLive
            ? "live"
            : isCompleted
              ? "finished"
              : "upcoming";
          const liveClock = isLive
            ? comp.status?.type?.shortDetail || comp.status?.displayClock || "CANLI"
            : undefined;

          matchMap.set(m.id, {
            ...m,
            homeScore: hasScore ? extractEspnScore(homeComp) : m.homeScore,
            awayScore: hasScore ? extractEspnScore(awayComp) : m.awayScore,
            status,
            liveClock,
          });
        }),
      );
    }
  } catch (err) {
    console.warn("ESPN futbol maç takvimi çekilemedi:", err);
  }
}

async function fetchEuroLeagueFixtures(matchMap: Map<string, MatchData>): Promise<void> {
  try {
    const seasonCode = getEuroLeagueSeasonCode();
    const euroData = await safeFetchJson<any>(
      `https://api-live.euroleague.net/v2/competitions/E/seasons/${seasonCode}/games`,
    );
    if (!Array.isArray(euroData?.data)) return;

    const fbGames = euroData.data.filter(
      (g: any) => g.local?.club?.code === "ULK" || g.road?.club?.code === "ULK",
    );

    const activeGameCodes: { matchId: string; gameCode: number }[] = [];
    const nowMs = Date.now();

    for (const g of fbGames) {
      const isFBLocal = g.local?.club?.code === "ULK";
      const isFBRoad = g.road?.club?.code === "ULK";
      const isoDate = resolveEuroLeagueUtcDate(g);
      const dateObj = isoDate ? new Date(isoDate) : new Date(NaN);
      const dateStr = formatIstanbulDate(dateObj);
      const timeStr = formatIstanbulTime(dateObj);

      const gameState = String(g.gameStatus || g.status || "").toLowerCase();
      const isLive =
        gameState === "live" ||
        gameState === "playing" ||
        (!g.played && ((g.local?.score ?? 0) > 0 || (g.road?.score ?? 0) > 0));
      const isFinished = Boolean(g.played) && !isLive;
      const hasScore = isFinished || isLive;

      const status: MatchStatus = isLive
        ? "live"
        : isFinished
          ? "finished"
          : "upcoming";

      const matchId = `el-${g.gameCode}`;
      const entry: MatchData = {
        id: matchId,
        branch: "Basketbol",
        competition: "Turkish Airlines EuroLeague",
        round: g.roundName || `Round ${g.round}`,
        homeTeam: isFBLocal
          ? "Fenerbahçe Beko"
          : g.local?.club?.name || "Ev Sahibi",
        homeLogo: isFBLocal ? "fener.png" : g.local?.club?.images?.crest,
        homeScore: hasScore ? String(g.local?.score ?? 0) : null,
        awayTeam: isFBRoad
          ? "Fenerbahçe Beko"
          : g.road?.club?.name || "Deplasman",
        awayLogo: isFBRoad ? "fener.png" : g.road?.club?.images?.crest,
        awayScore: hasScore ? String(g.road?.score ?? 0) : null,
        date: dateStr !== "Invalid Date" ? dateStr : "",
        time: timeStr !== "Invalid Date" ? timeStr : "20:45",
        stadium:
          g.venue?.name ||
          (isFBLocal
            ? "Ülker Spor ve Etkinlik Salonu"
            : `${g.local?.club?.name || "Rakip"} Salonu`),
        rawDate: isoDate || g.date,
        status,
        liveClock: isLive ? "CANLI" : undefined,
        leagueSlug: "euroleague",
      };

      matchMap.set(matchId, entry);
      if (isLive || isMatchInActiveWindow(entry.rawDate, nowMs)) {
        activeGameCodes.push({ matchId, gameCode: Number(g.gameCode) });
      }
    }

    if (activeGameCodes.length > 0) {
      await Promise.all(
        activeGameCodes.slice(0, 2).map(async ({ matchId, gameCode }) => {
          const header = await safeFetchJson<any>(
            `https://live.euroleague.net/api/Header?gamecode=${gameCode}&seasoncode=${seasonCode}`,
          );
          if (!header) return;
          const prev = matchMap.get(matchId);
          if (!prev) return;

          const liveNow = Boolean(header.Live);
          const scoreA = header.ScoreA !== undefined && header.ScoreA !== "" ? String(header.ScoreA).trim() : null;
          const scoreB = header.ScoreB !== undefined && header.ScoreB !== "" ? String(header.ScoreB).trim() : null;
          const hasScores = scoreA !== null && scoreB !== null && (Number(scoreA) > 0 || Number(scoreB) > 0);
          const quarterStr = String(header.Quarter || "").trim();
          const remTime = String(header.RemainingPartialTime || "").trim();
          const clock = liveNow
            ? [quarterStr ? `${quarterStr}.Ç` : "", remTime].filter(Boolean).join(" ") || "CANLI"
            : undefined;

          let status: MatchStatus = prev.status || "upcoming";
          if (liveNow) {
            status = "live";
          } else if (hasScores && (String(header.GameTime || "").startsWith("40") || prev.status === "finished")) {
            status = "finished";
          }

          matchMap.set(matchId, {
            ...prev,
            homeScore: liveNow || status === "finished" ? scoreA ?? prev.homeScore : prev.homeScore,
            awayScore: liveNow || status === "finished" ? scoreB ?? prev.awayScore : prev.awayScore,
            status,
            liveClock: clock,
          });
        }),
      );
    }
  } catch (err) {
    console.warn("EuroLeague maç takvimi çekilemedi:", err);
  }
}

async function fetchTbfBasketballFixtures(matchMap: Map<string, MatchData>): Promise<void> {
  try {
    const todayKey = getIstanbulDateKey();
    const [bslResolved, kbslResolved, dailyJson] = await Promise.all([
      resolveTbfLeagueAndTeam("bsl"),
      resolveTbfLeagueAndTeam("kbsl"),
      safeFetchJson<any>(`${TBF_API_BASE}/Match/get-daily-matches?matchDate=${todayKey}`),
    ]);

    const teamFetches: Promise<MatchData[]>[] = [];
    for (const resolved of [bslResolved, kbslResolved]) {
      if (resolved && resolved.teamProcessId) {
        teamFetches.push(
          safeFetchJson<any>(
            `${TBF_API_BASE}/Team/get-team-detail-matches-by-season-and-league?teamProcessId=${resolved.teamProcessId}&seasonId=${resolved.meta.seasonId}&leagueId=${resolved.meta.activityId}`,
          ).then((json) => parseTbfTeamMatchesJson(json, resolved.meta)),
        );
      }
    }

    const teamMatchLists = await Promise.all(teamFetches);
    for (const list of teamMatchLists) {
      for (const m of list) {
        matchMap.set(m.id, mergeMatchPreferringFresh(matchMap.get(m.id), m, false));
      }
    }

    const dailyMatches = parseTbfDailyMatchesJson(dailyJson);
    for (const dm of dailyMatches) {
      matchMap.set(dm.id, mergeMatchPreferringFresh(matchMap.get(dm.id), dm, true));
    }
  } catch (err) {
    console.warn("TBF basketbol fikstürü çekilemedi:", err);
  }
}

async function fetchVolleyballFixtures(matchMap: Map<string, MatchData>): Promise<void> {
  let tvfMatchCount = 0;
  try {
    const tvfResults = await Promise.all(
      TVF_VOLLEYBALL_LEAGUES.map(async (league) => {
        const res = await safeFetch(
          `https://tvf.org.tr/lig/${league.slug}?sekme=fikstur`,
        );
        if (!res || !res.ok) return [];
        const html = await res.text();
        return parseTvfLeagueFixtureHtml(html, league.competitionLabel);
      }),
    );

    for (const entries of tvfResults) {
      for (const entry of entries) {
        matchMap.set(entry.match.id, entry.match);
        tvfVolleyballMeta.set(entry.match.id, {
          setScores: entry.setScores,
          setStats: entry.setStats,
        });
        tvfMatchCount += 1;
      }
    }
  } catch {}

  if (tvfMatchCount === 0) {
    try {
      const [vLastRes, vNextRes] = await Promise.all([
        safeFetch(
          "https://www.thesportsdb.com/api/v1/json/123/eventslast.php?id=136619",
        ),
        safeFetch(
          "https://www.thesportsdb.com/api/v1/json/123/eventsnext.php?id=136619",
        ),
      ]);

      const parseTsdbVolley = async (res: Response | null) => {
        if (!res || !res.ok) return;
        const data = await res.json();
        const events = [...(data.results || []), ...(data.events || [])];

        events.forEach((item: any) => {
          const isFBHome = item.strHomeTeam?.includes("Fenerbah");
          const isFBAway = item.strAwayTeam?.includes("Fenerbah");
          const matchId = `tsdb-${item.idEvent}`;

          const rawDateStr = item.dateEvent
            ? `${item.dateEvent}T${item.strTime || "16:00:00"}Z`
            : undefined;
          const dateObj = rawDateStr
            ? new Date(rawDateStr)
            : new Date(item.dateEvent);

          const hasScores =
            item.intHomeScore !== null &&
            item.intHomeScore !== undefined &&
            item.intHomeScore !== "" &&
            item.intAwayScore !== null &&
            item.intAwayScore !== undefined &&
            item.intAwayScore !== "";

          const isPastWithoutScore =
            !hasScores &&
            rawDateStr &&
            new Date(rawDateStr).getTime() < Date.now() - 4 * 60 * 60 * 1000;

          if (isPastWithoutScore) return;

          matchMap.set(matchId, {
            id: matchId,
            branch: "Voleybol",
            competition: item.strLeague || "SMS Grup Efeler Ligi",
            round: item.intRound ? `${item.intRound}. Hafta` : "Lig Maçı",
            homeTeam: isFBHome ? "Fenerbahçe Medicana" : item.strHomeTeam,
            homeLogo: isFBHome ? "fener.png" : item.strHomeTeamBadge,
            homeScore: hasScores ? String(item.intHomeScore) : null,
            awayTeam: isFBAway ? "Fenerbahçe Medicana" : item.strAwayTeam,
            awayLogo: isFBAway ? "fener.png" : item.strAwayTeamBadge,
            awayScore: hasScores ? String(item.intAwayScore) : null,
            date: formatIstanbulDate(dateObj),
            time: formatIstanbulTime(dateObj),
            stadium: item.strVenue || "Burhan Felek Vestel Voleybol Salonu",
            rawDate: rawDateStr,
            status: hasScores ? "finished" : "upcoming",
          });
        });
      };

      await Promise.all([parseTsdbVolley(vLastRes), parseTsdbVolley(vNextRes)]);
    } catch {}
  }
}

export const fetchFixtures = async (
  forceRefresh: boolean = false,
): Promise<MatchData[]> => {
  const nowMs = Date.now();
  if (
    !forceRefresh &&
    cachedFixtures &&
    cachedFixtures.length > 0 &&
    nowMs - lastFetchTimestamp < FIXTURES_CACHE_TTL_MS
  ) {
    return cachedFixtures;
  }

  if (inFlightFixturesPromise) {
    return inFlightFixturesPromise;
  }

  inFlightFixturesPromise = (async (): Promise<MatchData[]> => {
    try {
      const matchMap = new Map<string, MatchData>();

      await Promise.all([
        fetchFootballFixtures(matchMap),
        fetchEuroLeagueFixtures(matchMap),
        fetchTbfBasketballFixtures(matchMap),
        fetchVolleyballFixtures(matchMap),
      ]);

      const allMatches = Array.from(matchMap.values());
      const persisted = loadPersistedFixtures();

      const branches = ["Futbol", "Basketbol", "Voleybol"] as const;
      for (const br of branches) {
        const freshForBranch = allMatches.filter((m) => m.branch === br);
        if (freshForBranch.length > 0) {
          lastGoodByBranch.set(br, freshForBranch);
        } else {
          const prevReal =
            lastGoodByBranch.get(br) ||
            persisted?.filter((m) => m.branch === br);
          if (prevReal && prevReal.length > 0) {
            allMatches.push(...prevReal);
          }
        }
      }

      const now = Date.now();
      const liveMatches = allMatches.filter((m) => m.status === "live");

      const upcoming = allMatches
        .filter(
          (m) =>
            m.status !== "live" &&
            m.status !== "finished" &&
            m.homeScore === null &&
            m.awayScore === null,
        )
        .sort((a, b) => {
          const timeA = a.rawDate
            ? new Date(a.rawDate).getTime()
            : now + 999999999;
          const timeB = b.rawDate
            ? new Date(b.rawDate).getTime()
            : now + 999999999;
          return timeA - timeB;
        });

      const past = allMatches
        .filter(
          (m) =>
            m.status === "finished" ||
            (m.status !== "live" &&
              (m.homeScore !== null || m.awayScore !== null)),
        )
        .sort((a, b) => {
          const timeA = a.rawDate ? new Date(a.rawDate).getTime() : 0;
          const timeB = b.rawDate ? new Date(b.rawDate).getTime() : 0;
          return timeB - timeA;
        });

      const result = [...liveMatches, ...upcoming, ...past];
      if (result.length > 0) {
        cachedFixtures = result;
        lastFetchTimestamp = Date.now();
        savePersistedFixtures(result);
      }
      return result;
    } catch {
      return cachedFixtures || loadPersistedFixtures() || [];
    } finally {
      inFlightFixturesPromise = null;
    }
  })();

  return inFlightFixturesPromise;
};
