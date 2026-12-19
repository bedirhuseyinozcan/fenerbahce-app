import type {
  Athlete,
  AthleteBranch,
  Lineup,
  LineupSubstitute,
  MatchData,
  MatchStat,
  MatchStatus,
  Player,
  TeamStanding,
} from "@/types";
import {
  formatIstanbulDate,
  formatIstanbulTime,
  parseIstanbulLocalIsoToUtc,
} from "@/utils/dateTime";

export const TBF_API_BASE = "https://miniappapi.tbf.org.tr/webapi-service/api";

export type TbfCompetitionPrefix = "bsl" | "kbsl";

export interface TbfLeagueMeta {
  prefix: TbfCompetitionPrefix;
  activityId: number;
  seasonId: number;
  competitionLabel: string;
}

const UPPERCASE_WORDS = new Set(["TBF", "BSL", "KBSL", "SK", "BK", "GS", "BJK", "OGM", "BOTAŞ", "ÇBK"]);

export function formatTbfNameTr(raw: string, isWomen: boolean = false): string {
  const trimmed = String(raw || "").trim().replace(/\s+/g, " ");
  if (!trimmed) return "";

  if (trimmed.toLocaleLowerCase("tr-TR").includes("fenerbah")) {
    return isWomen ? "Fenerbahçe Opet" : "Fenerbahçe Beko";
  }

  return trimmed
    .split(" ")
    .map((word) => {
      const upper = word.toLocaleUpperCase("tr-TR");
      if (UPPERCASE_WORDS.has(upper)) return upper;
      const lower = word.toLocaleLowerCase("tr-TR");
      return lower.replace(/^([^a-zçğıöşü]*)([a-zçğıöşü])/i, (_m, lead, ch) => {
        return `${lead}${ch.toLocaleUpperCase("tr-TR")}`;
      });
    })
    .join(" ");
}

export function isFenerbahceTeamName(name?: string | null): boolean {
  return String(name || "").toLocaleLowerCase("tr-TR").includes("fenerbah");
}

type TbfRawObj = Record<string, unknown>;

function asRecord(val: unknown): TbfRawObj | null {
  return val && typeof val === "object" ? (val as TbfRawObj) : null;
}

export function pickLatestTbfLeagueSeason(
  json: unknown,
  prefix: TbfCompetitionPrefix,
): TbfLeagueMeta | null {
  const root = asRecord(json);
  const rows = Array.isArray(root?.data) ? root.data : [];
  if (rows.length === 0) return null;

  const first = asRecord(rows[0]);
  const activityId = Number(first?.faaliyet_ID ?? first?.activityId);
  const seasonId = Number(first?.sezon_ID ?? first?.seasonId);
  if (!Number.isFinite(activityId) || !Number.isFinite(seasonId)) return null;

  return {
    prefix,
    activityId,
    seasonId,
    competitionLabel:
      prefix === "kbsl"
        ? "Kadınlar Basketbol Süper Ligi"
        : "Türkiye Sigorta BSL",
  };
}

export function parseTbfStandingsJson(
  json: unknown,
  isWomen: boolean = false,
): { standings: TeamStanding[]; fenerbahceTeamProcessId: number | null } {
  const root = asRecord(json);
  const groups = Array.isArray(root?.data) ? root.data : [];
  const rows: TbfRawObj[] = [];
  for (const g of groups) {
    const groupObj = asRecord(g);
    if (Array.isArray(groupObj?.standings)) {
      for (const item of groupObj.standings) {
        const rec = asRecord(item);
        if (rec) rows.push(rec);
      }
    }
  }

  let fenerbahceTeamProcessId: number | null = null;
  const standings: TeamStanding[] = rows.map((row: TbfRawObj, idx: number) => {
    const rawName = String(row?.takimAdi || "Takım");
    const isFB = isFenerbahceTeamName(rawName);
    const processId = Number(row?.takimIslemId);
    if (isFB && Number.isFinite(processId)) {
      fenerbahceTeamProcessId = processId;
    }

    const played = Number(row?.o ?? 0) || 0;
    const win = Number(row?.g ?? 0) || 0;
    const loss = Number(row?.m ?? 0) || 0;
    const pf = Number(row?.a ?? 0) || 0;
    const pa = Number(row?.y ?? 0) || 0;
    const points = Number(row?.puan ?? win * 2 + loss) || 0;

    return {
      rank: Number(row?.sira) || idx + 1,
      teamId: String(row?.takimIslemId ?? idx),
      teamName: formatTbfNameTr(rawName, isWomen),
      badge: isFB ? "fener.png" : String(row?.teamLogo || ""),
      played,
      win,
      draw: 0,
      loss,
      goalsFor: pf,
      goalsAgainst: pa,
      goalDifference: pf - pa,
      points,
    };
  });

  standings.sort((a, b) => a.rank - b.rank);
  return { standings, fenerbahceTeamProcessId };
}

function resolveTbfMatchStatus(
  rawStatus?: string | null,
  statusId?: number | null,
  isPlayed?: boolean | null,
  homeScore?: string | null,
  awayScore?: string | null,
): MatchStatus {
  const s = String(rawStatus || "").toLocaleLowerCase("tr-TR");
  if (
    s.includes("canlı") ||
    s.includes("canli") ||
    s.includes("oynanıyor") ||
    s.includes("oynaniyor") ||
    s.includes("devam") ||
    statusId === 2
  ) {
    return "live";
  }
  if (isPlayed === true || s.includes("oynandı") || s.includes("oynandi") || statusId === 1) {
    return "finished";
  }
  const hasH = homeScore !== null && homeScore !== undefined && homeScore !== "" && homeScore !== "-";
  const hasA = awayScore !== null && awayScore !== undefined && awayScore !== "" && awayScore !== "-";
  if (hasH && hasA) {
    const hn = Number(homeScore);
    const an = Number(awayScore);
    if (Number.isFinite(hn) && Number.isFinite(an) && (hn > 0 || an > 0)) {
      return "finished";
    }
  }
  return "upcoming";
}

function normalizeScoreValue(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s || s === "-" || !/^\d+$/.test(s)) return null;
  return s;
}

export function parseTbfTeamMatchesJson(
  json: unknown,
  meta: TbfLeagueMeta,
): MatchData[] {
  const root = asRecord(json);
  const dataObj = asRecord(root?.data);
  const list = Array.isArray(dataObj?.maclar) ? dataObj.maclar : [];
  const isWomen = meta.prefix === "kbsl";
  const matches: MatchData[] = [];

  for (const rawItem of list) {
    const item = asRecord(rawItem);
    if (!item) continue;
    const numericId = Math.round(Number(item?.matchId));
    if (!Number.isFinite(numericId) || numericId <= 0) continue;

    const rawHome = String(item?.takimA || "").trim();
    const rawAway = String(item?.takimB || "").trim();
    if (!rawHome || !rawAway) continue;

    const isFBHome = isFenerbahceTeamName(rawHome);
    const isFBAway = isFenerbahceTeamName(rawAway);
    if (!isFBHome && !isFBAway) continue;

    const scoreA = normalizeScoreValue(item?.skorA);
    const scoreB = normalizeScoreValue(item?.skorB);
    const status = resolveTbfMatchStatus(
      typeof item?.durum === "string" ? item.durum : null,
      typeof item?.durumId === "number" ? item.durumId : null,
      typeof item?.isPlayed === "boolean" ? item.isPlayed : null,
      scoreA,
      scoreB,
    );
    const hasScore = status === "live" || status === "finished";

    const rawDate = parseIstanbulLocalIsoToUtc(
      typeof item?.tarih === "string" ? item.tarih : undefined,
    );
    const dateObj = rawDate ? new Date(rawDate) : new Date(NaN);
    const dateStr = formatIstanbulDate(dateObj);
    const timeStr = formatIstanbulTime(dateObj);

    const defaultHomeArena = isWomen
      ? "Ülker Spor ve Etkinlik Salonu Metro Enerji"
      : "Ülker Spor ve Etkinlik Salonu";

    matches.push({
      id: `tbf-${numericId}`,
      branch: "Basketbol",
      competition: meta.competitionLabel,
      round: String(item?.formattedWeek || "").trim() || "Lig Maçı",
      homeTeam: formatTbfNameTr(rawHome, isWomen),
      homeLogo: isFBHome ? "fener.png" : String(item?.takimALogo || "") || undefined,
      homeScore: hasScore ? scoreA ?? "0" : null,
      awayTeam: formatTbfNameTr(rawAway, isWomen),
      awayLogo: isFBAway ? "fener.png" : String(item?.takimBLogo || "") || undefined,
      awayScore: hasScore ? scoreB ?? "0" : null,
      date: dateStr !== "Invalid Date" ? dateStr : "",
      time: timeStr !== "Invalid Date" ? timeStr : "18:00",
      stadium:
        String(item?.salon || "").trim() ||
        (isFBHome ? defaultHomeArena : `${formatTbfNameTr(rawHome, isWomen)} Salonu`),
      rawDate,
      status,
      liveClock: status === "live" ? "CANLI" : undefined,
      leagueSlug: meta.prefix,
    });
  }

  return matches;
}

export function parseTbfDailyMatchesJson(json: unknown): MatchData[] {
  const root = asRecord(json);
  const groups = Array.isArray(root?.data) ? root.data : [];
  const matches: MatchData[] = [];

  for (const rawGroup of groups) {
    const group = asRecord(rawGroup);
    const items = Array.isArray(group?.matches) ? group.matches : [];
    for (const rawItem of items) {
      const item = asRecord(rawItem);
      if (!item) continue;
      const code = String(item?.activityCode || "").toLowerCase();
      if (code !== "bsl" && code !== "kbsl") continue;

      const homeTeamObj = asRecord(item?.homeTeam);
      const awayTeamObj = asRecord(item?.awayTeam);
      const rawHome = String(homeTeamObj?.name || "").trim();
      const rawAway = String(awayTeamObj?.name || "").trim();
      const isFBHome = isFenerbahceTeamName(rawHome);
      const isFBAway = isFenerbahceTeamName(rawAway);
      if (!isFBHome && !isFBAway) continue;

      const numericId = Math.round(Number(item?.matchId));
      if (!Number.isFinite(numericId) || numericId <= 0) continue;

      const isWomen = code === "kbsl";
      const scoreA = normalizeScoreValue(homeTeamObj?.score);
      const scoreB = normalizeScoreValue(awayTeamObj?.score);
      const rawDate = parseIstanbulLocalIsoToUtc(
        typeof item?.matchDate === "string" ? item.matchDate : undefined,
      );
      const startMs = rawDate ? Date.parse(rawDate) : NaN;
      const nowMs = Date.now();

      let status = resolveTbfMatchStatus(
        typeof item?.matchStatus === "string"
          ? item.matchStatus
          : typeof item?.durum === "string"
            ? item.durum
            : null,
        typeof item?.matchStatusId === "number" ? item.matchStatusId : null,
        typeof item?.isPlayed === "boolean" ? item.isPlayed : null,
        scoreA,
        scoreB,
      );

      if (
        status === "upcoming" &&
        !Number.isNaN(startMs) &&
        nowMs >= startMs &&
        nowMs <= startMs + 3 * 60 * 60 * 1000 &&
        (scoreA !== null || scoreB !== null)
      ) {
        status = "live";
      }

      const hasScore = status === "live" || status === "finished";
      const dateObj = rawDate ? new Date(rawDate) : new Date(NaN);
      const dateStr = formatIstanbulDate(dateObj);
      const timeStr = formatIstanbulTime(dateObj);

      const clockLabel =
        status === "live"
          ? String(item?.periodName || item?.quarter || item?.matchTime || "CANLI").trim()
          : undefined;

      matches.push({
        id: `tbf-${numericId}`,
        branch: "Basketbol",
        competition: isWomen
          ? "Kadınlar Basketbol Süper Ligi"
          : "Türkiye Sigorta BSL",
        round: String(item?.week || "").trim() || "Lig Maçı",
        homeTeam: formatTbfNameTr(rawHome, isWomen),
        homeLogo: isFBHome ? "fener.png" : String(homeTeamObj?.logoUrl || "") || undefined,
        homeScore: hasScore ? scoreA ?? "0" : null,
        awayTeam: formatTbfNameTr(rawAway, isWomen),
        awayLogo: isFBAway ? "fener.png" : String(awayTeamObj?.logoUrl || "") || undefined,
        awayScore: hasScore ? scoreB ?? "0" : null,
        date: dateStr !== "Invalid Date" ? dateStr : "",
        time: timeStr !== "Invalid Date" ? timeStr : String(item?.matchTime || "18:00"),
        stadium:
          String(item?.venueName || "").trim() || "Ülker Spor ve Etkinlik Salonu",
        rawDate,
        status,
        liveClock: clockLabel,
        leagueSlug: code,
      });
    }
  }

  return matches;
}

const BASKETBALL_STARTING_SLOTS: { x: number; y: number; pos: string }[] = [
  { x: 50, y: 78, pos: "PG" },
  { x: 22, y: 60, pos: "SG" },
  { x: 78, y: 60, pos: "SF" },
  { x: 30, y: 32, pos: "PF" },
  { x: 70, y: 32, pos: "C" },
];

export function buildBasketballLineup(
  startersRaw: unknown[],
  benchRaw: unknown[],
  coachName: string = "",
): Lineup {
  const startingXI: Player[] = startersRaw.slice(0, 5).map((rawP, idx) => {
    const p = asRecord(rawP);
    const slot = BASKETBALL_STARTING_SLOTS[idx] || { x: 50, y: 50, pos: "G" };
    const pts = Number(p?.points ?? p?.Points ?? 0);
    const ast = Number(p?.assists ?? p?.Assistances ?? 0);
    const num = parseInt(String(p?.jerseyNumber ?? p?.Dorsal ?? idx + 1), 10);
    const name = String(p?.playerName ?? p?.Player ?? "Oyuncu").trim();

    return {
      id: String(p?.playerId ?? p?.Player_ID ?? `bb-st-${idx}`).trim(),
      number: Number.isFinite(num) ? num : idx + 1,
      name: formatPlayerDisplayName(name),
      position: slot.pos,
      gridPosition: { x: slot.x, y: slot.y },
      goals: pts > 0 ? pts : undefined,
      assists: ast > 0 ? ast : undefined,
    };
  });

  const substitutes: LineupSubstitute[] = benchRaw.map((rawP, idx) => {
    const p = asRecord(rawP);
    const pts = Number(p?.points ?? p?.Points ?? 0);
    const reb = Number(p?.totalRebounds ?? p?.TotalRebounds ?? 0);
    const ast = Number(p?.assists ?? p?.Assistances ?? 0);
    const num = parseInt(String(p?.jerseyNumber ?? p?.Dorsal ?? idx + 6), 10);
    const name = String(p?.playerName ?? p?.Player ?? "Yedek").trim();
    const statLabel =
      pts > 0 || reb > 0 || ast > 0
        ? `${pts}S • ${reb}R • ${ast}A`
        : "Yedek";

    return {
      id: String(p?.playerId ?? p?.Player_ID ?? `bb-sub-${idx}`).trim(),
      number: Number.isFinite(num) ? num : idx + 6,
      name: formatPlayerDisplayName(name),
      position: statLabel,
    };
  });

  return {
    formation: "İlk 5",
    coach: coachName ? formatCoachName(coachName) : "",
    startingXI,
    substitutes,
    isConfirmed: startingXI.length > 0,
  };
}

function toSmartLower(raw: string): string {
  const hasTurkishChars = /[ÇĞİÖŞÜçğıöşü]/.test(raw);
  return hasTurkishChars ? raw.toLocaleLowerCase("tr-TR") : raw.toLowerCase();
}

function formatPlayerDisplayName(raw: string): string {
  if (!raw.includes(",")) return raw;
  const [last, first] = raw.split(",").map((s) => s.trim());
  if (!first) return raw;
  const titleCase = (w: string) =>
    toSmartLower(w).replace(
      /(^|\s)([a-zçğıöşü])/g,
      (_m, sp, ch) => `${sp}${ch.toLocaleUpperCase("tr-TR")}`,
    );
  return `${titleCase(first)} ${titleCase(last)}`;
}

function formatCoachName(raw: string): string {
  const cleaned = formatPlayerDisplayName(raw.trim());
  return cleaned
    .split(" ")
    .map((w) => {
      const lower = toSmartLower(w);
      return lower.replace(/^([a-zçğıöşü])/, (ch) => ch.toLocaleUpperCase("tr-TR"));
    })
    .join(" ");
}

export function buildBasketballTeamStats(
  homeTotalRaw: unknown,
  awayTotalRaw: unknown,
): MatchStat[] {
  const homeTotal = asRecord(homeTotalRaw);
  const awayTotal = asRecord(awayTotalRaw);
  if (!homeTotal || !awayTotal) return [];
  const stats: MatchStat[] = [];

  const pushPair = (
    label: string,
    hNum: number,
    aNum: number,
    hDisplay?: string,
    aDisplay?: string,
  ) => {
    if (!Number.isFinite(hNum) || !Number.isFinite(aNum)) return;
    if (hNum === 0 && aNum === 0 && !hDisplay && !aDisplay) return;
    const total = hNum + aNum;
    stats.push({
      label,
      homeValue: hDisplay ?? String(hNum),
      awayValue: aDisplay ?? String(aNum),
      homePercentage: total > 0 ? Math.round((hNum / total) * 100) : 50,
    });
  };

  pushPair(
    "2 Sayı İsabeti",
    Number(homeTotal.twoPointPercentage ?? 0),
    Number(awayTotal.twoPointPercentage ?? 0),
    `${homeTotal.twoPointShots ?? 0}/${homeTotal.twoPointShotAttempts ?? 0} (%${homeTotal.twoPointPercentage ?? 0})`,
    `${awayTotal.twoPointShots ?? 0}/${awayTotal.twoPointShotAttempts ?? 0} (%${awayTotal.twoPointPercentage ?? 0})`,
  );
  pushPair(
    "3 Sayı İsabeti",
    Number(homeTotal.threePointPercentage ?? 0),
    Number(awayTotal.threePointPercentage ?? 0),
    `${homeTotal.threePointShots ?? 0}/${homeTotal.threePointShotAttempts ?? 0} (%${homeTotal.threePointPercentage ?? 0})`,
    `${awayTotal.threePointShots ?? 0}/${awayTotal.threePointShotAttempts ?? 0} (%${awayTotal.threePointPercentage ?? 0})`,
  );
  pushPair(
    "Serbest Atış",
    Number(homeTotal.freeThrowPercentage ?? 0),
    Number(awayTotal.freeThrowPercentage ?? 0),
    `${homeTotal.freeThrows ?? 0}/${homeTotal.freeThrowAttempts ?? 0} (%${homeTotal.freeThrowPercentage ?? 0})`,
    `${awayTotal.freeThrows ?? 0}/${awayTotal.freeThrowAttempts ?? 0} (%${awayTotal.freeThrowPercentage ?? 0})`,
  );
  pushPair(
    "Toplam Ribaund",
    Number(homeTotal.totalRebounds ?? 0),
    Number(awayTotal.totalRebounds ?? 0),
  );
  pushPair(
    "Asist",
    Number(homeTotal.assists ?? 0),
    Number(awayTotal.assists ?? 0),
  );
  pushPair(
    "Top Çalma",
    Number(homeTotal.steals ?? 0),
    Number(awayTotal.steals ?? 0),
  );
  pushPair(
    "Blok",
    Number(homeTotal.blocks ?? 0),
    Number(awayTotal.blocks ?? 0),
  );
  pushPair(
    "Top Kaybı",
    Number(homeTotal.turnovers ?? 0),
    Number(awayTotal.turnovers ?? 0),
  );

  return stats;
}

function classifyTbfBasketballPosition(
  p: Record<string, unknown>,
  branch: AthleteBranch,
): { position: string; category: "Gard" | "Forvet/Pivot" } {
  const rawPos = String(
    p?.position ?? p?.positionName ?? p?.mevki ?? p?.role ?? "",
  ).trim();
  const posLower = rawPos.toLocaleLowerCase("tr-TR");

  if (
    posLower.includes("gard") ||
    posLower.includes("guard") ||
    posLower.includes("pg") ||
    posLower.includes("sg") ||
    posLower.includes("oyun kurucu") ||
    posLower.includes("şutör")
  ) {
    return { position: rawPos || "Gard", category: "Gard" };
  }

  if (
    posLower.includes("pivot") ||
    posLower.includes("center") ||
    posLower.includes("forvet") ||
    posLower.includes("forward") ||
    posLower.includes("pf") ||
    posLower.includes("sf") ||
    posLower.includes("uzun") ||
    posLower === "c"
  ) {
    return { position: rawPos || "Forvet/Pivot", category: "Forvet/Pivot" };
  }

  const heightRaw = parseFloat(String(p?.height ?? "").replace(",", "."));
  if (Number.isFinite(heightRaw) && heightRaw > 0) {
    const heightCm = heightRaw < 3 ? heightRaw * 100 : heightRaw;
    const threshold = branch === "Kadın Basketbol" ? 184 : 197;
    if (heightCm >= threshold) {
      return { position: "Forvet / Pivot", category: "Forvet/Pivot" };
    }
    return { position: "Gard", category: "Gard" };
  }

  return { position: "Basketbolcu", category: "Forvet/Pivot" };
}

export function parseTbfRosterJson(
  json: unknown,
  branch: AthleteBranch,
  sourceLabel: string,
): Athlete[] {
  const root = asRecord(json);
  const rows = Array.isArray(root?.data) ? root.data : [];
  const list: Athlete[] = [];

  for (const rawP of rows) {
    const p = asRecord(rawP);
    if (!p) continue;
    const first = String(p?.firstName || "").trim();
    const last = String(p?.lastName || "").trim();
    const name = `${first} ${last}`.trim();
    if (!name) continue;

    const jerseyNum = parseInt(String(p?.jerseyNo ?? ""), 10);
    const games = Number(p?.macSayisi ?? 0) || 0;
    const totalPts = Number(p?.sayi ?? 0) || 0;
    const totalPir = Number(p?.verimlilikPuani ?? 0) || 0;

    const countryRaw = String(p?.country || "").trim();
    const country = countryRaw
      ? countryRaw
          .toLocaleLowerCase("tr-TR")
          .replace(/(^|\s)([a-zçğıöşü])/g, (_m, sp, ch) => `${sp}${ch.toLocaleUpperCase("tr-TR")}`)
      : undefined;

    const { position, category } = classifyTbfBasketballPosition(
      p as Record<string, unknown>,
      branch,
    );

    list.push({
      id: `tbf-p-${p?.personId ?? name}`,
      number: Number.isFinite(jerseyNum) ? jerseyNum : 0,
      name,
      position,
      category,
      country,
      branch,
      image: String(p?.playerPhoto || "").trim() || undefined,
      age: typeof p?.age === "number" && p.age > 0 ? p.age : undefined,
      height: p?.height ? `${p.height} cm` : undefined,
      source: "tbf",
      stats:
        games > 0
          ? {
              appearances: games,
              pointsPerGame: Math.round((totalPts / games) * 10) / 10,
              pir: Math.round((totalPir / games) * 10) / 10,
              sourceLabel,
            }
          : undefined,
    });
  }

  return list.sort((a, b) => {
    const ga = a.stats?.appearances ?? 0;
    const gb = b.stats?.appearances ?? 0;
    if (gb !== ga) return gb - ga;
    return a.number - b.number;
  });
}
