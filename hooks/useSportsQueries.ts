import {
  fetchAthletes,
  getFallbackAthletesByBranch,
} from "@/services/athleteService";
import {
  fetchFixturesSmart,
  getCachedFixturesSync,
  getCachedFixturesUpdatedAtSync,
  isMatchInActiveWindow,
  resolveMatchStatus,
} from "@/services/fixtureService";
import {
  getInstantMatchPreview,
  getMatchDetail,
} from "@/services/matchDetailService";
import {
  fetchNews,
  getCachedNewsSync,
  getCachedNewsUpdatedAtSync,
} from "@/services/newsService";
import {
  fetchStandingsByLeague,
  getCachedStandingsSync,
  getCachedStandingsUpdatedAtSync,
  type StandingsLeagueKey,
} from "@/services/standingsService";
import { fetchKadikoyWeather } from "@/services/weatherService";
import type { AthleteBranch, MatchData, MatchDetailData } from "@/types";
import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

export function computeFixturesPollingInterval(
  list: MatchData[] | undefined,
  isFocused: boolean,
  nowMs: number = Date.now(),
): number | false {
  if (!isFocused || !Array.isArray(list) || list.length === 0) return false;
  const hasLive = list.some((m) => resolveMatchStatus(m) === "live");
  if (hasLive) return 15_000;
  const hasActiveWindow = list.some(
    (m) =>
      resolveMatchStatus(m) !== "finished" &&
      isMatchInActiveWindow(m.rawDate, nowMs),
  );
  if (hasActiveWindow) return 30_000;
  return false;
}

export function useFixturesQuery() {
  const isFocused = useIsFocused();

  return useQuery({
    queryKey: ["fixtures"],
    queryFn: () => fetchFixturesSmart(),
    initialData: () => getCachedFixturesSync() ?? undefined,
    initialDataUpdatedAt: () => getCachedFixturesUpdatedAtSync(),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchInterval: (query) =>
      computeFixturesPollingInterval(query.state.data, isFocused),
  });
}

export function useMatchDetailQuery(matchId: string) {
  const isFocused = useIsFocused();

  return useQuery({
    queryKey: ["matchDetail", matchId],
    queryFn: () => getMatchDetail(matchId, true),
    placeholderData: () => getInstantMatchPreview(matchId) ?? undefined,
    staleTime: 20_000,
    refetchInterval: (query) => {
      if (!isFocused) return false;
      const data = query.state.data as MatchDetailData | undefined;
      if (!data) return false;
      const status = resolveMatchStatus(data);
      if (status === "live") return 15_000;
      if (status === "upcoming" && data.rawDate) {
        const diff = new Date(data.rawDate).getTime() - Date.now();
        if (!Number.isNaN(diff) && diff > -TWO_HOURS_MS && diff < TWO_HOURS_MS) {
          return 30_000;
        }
      }
      return false;
    },
  });
}

export function useStandingsQuery(league: StandingsLeagueKey) {
  return useQuery({
    queryKey: ["standings", league],
    queryFn: () => fetchStandingsByLeague(league, true),
    initialData: () => getCachedStandingsSync(league) ?? undefined,
    initialDataUpdatedAt: () => getCachedStandingsUpdatedAtSync(league),
    staleTime: 2 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useNewsQuery() {
  return useQuery({
    queryKey: ["news"],
    queryFn: () => fetchNews(true),
    initialData: () => getCachedNewsSync() ?? undefined,
    initialDataUpdatedAt: () => getCachedNewsUpdatedAtSync(),
    staleTime: 3 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useAthletesQuery(branch: AthleteBranch | "Tümü") {
  return useQuery({
    queryKey: ["athletes", branch],
    queryFn: () => fetchAthletes(branch),
    placeholderData: () => getFallbackAthletesByBranch(branch),
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useKadikoyWeatherQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["weather", "kadikoy"],
    queryFn: fetchKadikoyWeather,
    enabled,
    staleTime: 15 * 60_000,
    refetchOnWindowFocus: false,
  });
}
