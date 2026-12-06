export type MatchStatus = "upcoming" | "live" | "finished";

export interface MatchData {
  id: string;
  branch: string;
  competition: string;
  round?: string;
  homeTeam: string;
  homeLogo?: string;
  homeScore?: string | null;
  awayTeam: string;
  awayLogo?: string;
  awayScore?: string | null;
  date: string;
  time: string;
  stadium: string;
  rawDate?: string;
  status?: MatchStatus;
  liveClock?: string;
  leagueSlug?: string;
}

export interface PredictionData {
  matchId: string;
  homeScore: number;
  awayScore: number;
  createdAt: string;
}

export interface PredictionLeagueProfile {
  nickname: string;
  roomCode: string;
}

export interface RemotePredictionRow {
  roomCode: string;
  deviceId: string;
  nickname: string;
  matchId: string;
  homeScore: number;
  awayScore: number;
  createdAt: string;
}

export interface LeaderboardEntry {
  deviceId: string;
  nickname: string;
  totalPoints: number;
  exactHits: number;
  correctOutcomes: number;
  totalPredictions: number;
  scoredPredictions: number;
  isMe: boolean;
}

export interface HistoricalEvent {
  id: string;
  day: number;
  month: number;
  year: number;
  title: string;
  description: string;
  category: "Şampiyonluk" | "Derbi Zaferi" | "Avrupa" | "Kulüp Tarihi";
  score?: string;
}

export interface NewsData {
  id: string;
  title: string;
  link: string;
  image: string;
  date: string;
  category: string;
  source?: string;
  publishedAtMs?: number;
}

export interface TeamStanding {
  rank: number;
  teamId: string;
  teamName: string;
  badge: string;
  played: number;
  win: number;
  draw: number;
  loss: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

export type EventType =
  | "goal"
  | "yellow-card"
  | "red-card"
  | "substitution"
  | "var"
  | "basket-3pt"
  | "basket-2pt"
  | "timeout"
  | "ace"
  | "block"
  | "spike";

export interface MatchEvent {
  id: string;
  minute: number;
  extraMinute?: number;
  type: EventType;
  team: "home" | "away";
  player: string;
  detail?: string;
  quarterOrSet?: string;
}

export interface Player {
  id: string;
  number: number;
  name: string;
  position: string;
  gridPosition: { x: number; y: number };
  goals?: number;
  assists?: number;
  yellowCards?: number;
  redCards?: number;
}

export interface LineupSubstitute {
  id: string;
  number: number;
  name: string;
  position: string;
  goals?: number;
  assists?: number;
  yellowCards?: number;
  redCards?: number;
}

export interface Lineup {
  formation: string;
  coach: string;
  startingXI: Player[];
  substitutes: LineupSubstitute[];
  isConfirmed?: boolean;
}

export interface MatchStat {
  label: string;
  homeValue: number | string;
  awayValue: number | string;
  homePercentage: number;
}

export type CommentaryImportance =
  | "goal"
  | "card"
  | "chance"
  | "sub"
  | "whistle"
  | "info";

export interface CommentaryItem {
  id: string;
  clock: string;
  minute: number;
  text: string;
  importance: CommentaryImportance;
  team?: "home" | "away";
}

export interface MatchMomentum {
  homeScore: number;
  awayScore: number;
  homePercentage: number;
  label: string;
}

export interface MatchDetailData extends MatchData {
  status: "upcoming" | "live" | "finished";
  referee?: string;
  broadcastChannel?: string;
  quarterScores?: string[];
  events: MatchEvent[];
  homeLineup: Lineup;
  awayLineup: Lineup;
  stats: MatchStat[];
  commentary?: CommentaryItem[];
  momentum?: MatchMomentum | null;
}

export type AthleteBranch =
  | "Futbol"
  | "Basketbol"
  | "Voleybol"
  | "Kadın Basketbol"
  | "Erkek Voleybol"
  | "Kadın Futbol";

export type AthleteCategory =
  | "Kaleci"
  | "Defans"
  | "Orta Saha"
  | "Forvet"
  | "Gard"
  | "Forvet/Pivot"
  | "Smaçör"
  | "Pasör"
  | "Orta Oyuncu"
  | "Libero";

export type AthleteDataSource =
  | "espn"
  | "euroleague"
  | "tbf"
  | "wikipedia"
  | "season-list";

export interface AthleteSeasonStats {
  appearances?: number;
  goals?: number;
  assists?: number;
  yellowCards?: number;
  redCards?: number;
  minutesPlayed?: number;
  pointsPerGame?: number;
  reboundsPerGame?: number;
  assistsPerGame?: number;
  pir?: number;
  sourceLabel?: string;
}

export interface Athlete {
  id: string;
  name: string;
  number: number;
  position: string;
  category: AthleteCategory;
  country?: string;
  branch: AthleteBranch;
  image?: string;
  age?: number;
  height?: string;
  weight?: string;
  source?: AthleteDataSource;
  stats?: AthleteSeasonStats;
}

export interface NotificationPreferences {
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
  workerBaseUrl: string;
}

export interface ScheduledReminderSpec {
  matchId: string;
  offsetMinutes: 60 | 15;
  fireAtMs: number;
  title: string;
  body: string;
}

