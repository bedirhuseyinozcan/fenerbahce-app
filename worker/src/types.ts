import type { MatchWatcher } from "./MatchWatcher";

export interface Env {
  DB: D1Database;
  MATCH_WATCHER: DurableObjectNamespace<MatchWatcher>;
  DEFAULT_NTFY_TOPIC?: string;
}

export interface StoredPrefs {
  enabled: boolean;
  remind60Min: boolean;
  remind15Min: boolean;
  branches: {
    Futbol: boolean;
    Basketbol: boolean;
    Voleybol: boolean;
  };
  events: {
    goals: boolean;
    cards: boolean;
    kickoffAndFullTime: boolean;
    lineups: boolean;
    quarterAndSetEnds: boolean;
  };
}

export interface DeviceRecord {
  device_id: string;
  expo_push_token: string | null;
  ntfy_topic: string | null;
  prefs_json: string;
  updated_at: string;
}

export type {
  DiffNotificationEvent,
  EuroLeagueSnapshot,
  FootballSnapshot,
  WorkerDiffEventType,
} from "./matchDiff";

export interface WatchTargetMeta {
  matchId: string;
  branch: "Futbol" | "Basketbol";
  leagueSlug?: string;
  seasonCode?: string;
  homeTeam?: string;
  awayTeam?: string;
  kickoffMs?: number;
  watchedSinceMs?: number;
}

export interface ExpoPushDispatchSummary {
  attempted: number;
  ok: number;
  failed: number;
  errors: string[];
  unregisteredTokens: string[];
}

export interface PredictionRecord {
  id?: number;
  room_code: string;
  device_id: string;
  nickname: string;
  match_id: string;
  home_score: number;
  away_score: number;
  created_at: string;
}

export interface FinishedMatchScore {
  matchId: string;
  homeScore: number;
  awayScore: number;
}

export interface WorkerLeaderboardEntry {
  deviceId: string;
  nickname: string;
  totalPoints: number;
  exactHits: number;
  correctOutcomes: number;
  totalPredictions: number;
  scoredPredictions: number;
}
