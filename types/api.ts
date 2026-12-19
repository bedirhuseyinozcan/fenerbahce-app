export type EspnScoreValue =
  | number
  | string
  | { value?: number | string | null; displayValue?: string | null };

export interface EspnLogoDto {
  href?: string;
}

export interface EspnTeamDto {
  id?: string | number;
  displayName?: string;
  logo?: string;
  logos?: EspnLogoDto[];
}

export interface EspnCompetitorDto {
  id?: string | number;
  homeAway?: "home" | "away" | string;
  team?: EspnTeamDto;
  score?: EspnScoreValue | null;
}

export interface EspnStatusTypeDto {
  state?: string;
  completed?: boolean;
  shortDetail?: string;
}

export interface EspnStatusDto {
  displayClock?: string;
  type?: EspnStatusTypeDto;
}

export interface EspnCompetitionDto {
  date?: string;
  competitors?: EspnCompetitorDto[];
  status?: EspnStatusDto;
  notes?: { headline?: string }[];
  round?: { displayName?: string };
  venue?: { fullName?: string };
}

export interface EspnEventDto {
  id?: string | number;
  competitions?: EspnCompetitionDto[];
}

export interface EspnEventsResponseDto {
  events?: EspnEventDto[];
}

export interface EspnRosterPlayerDto {
  starter?: boolean;
  jersey?: string;
  formationPlace?: string | number;
  athlete?: {
    id?: string | number;
    displayName?: string;
    fullName?: string;
  };
  position?: {
    displayName?: string;
    abbreviation?: string;
  };
}

export interface EspnTeamRosterDto {
  team?: { id?: string | number };
  formation?: string;
  coach?: { displayName?: string; fullName?: string }[];
  roster?: EspnRosterPlayerDto[];
}

export interface EspnKeyEventDto {
  id?: string | number;
  clock?: { displayValue?: string };
  type?: { id?: string; text?: string };
  team?: { id?: string | number; displayName?: string };
  participants?: {
    athlete?: { displayName?: string; fullName?: string };
  }[];
  text?: string;
  scoringPlay?: boolean;
}

export interface EspnBoxscoreStatDto {
  name?: string;
  displayValue?: string;
}

export interface EspnBoxscoreTeamDto {
  team?: { id?: string | number };
  statistics?: EspnBoxscoreStatDto[];
}

export interface EspnSummaryResponseDto {
  header?: {
    competitions?: EspnCompetitionDto[];
    league?: { name?: string; slug?: string };
    season?: { name?: string };
  };
  rosters?: EspnTeamRosterDto[];
  keyEvents?: EspnKeyEventDto[];
  commentary?: unknown[];
  boxscore?: {
    teams?: EspnBoxscoreTeamDto[];
  };
  gameInfo?: {
    venue?: { fullName?: string };
    officials?: { displayName?: string; fullName?: string }[];
  };
}

export interface EspnStandingStatDto {
  name?: string;
  value?: number;
  displayValue?: string;
}

export interface EspnStandingsEntryDto {
  team?: EspnTeamDto;
  stats?: EspnStandingStatDto[];
}

export interface EspnStandingsGroupDto {
  standings?: { entries?: EspnStandingsEntryDto[] };
  children?: EspnStandingsGroupDto[];
}

export interface EspnStandingsResponseDto extends EspnStandingsGroupDto {}

export interface EuroLeagueClubDto {
  code?: string;
  name?: string;
  images?: { crest?: string };
}

export interface EuroLeaguePartialsDto {
  partials1?: number;
  partials2?: number;
  partials3?: number;
  partials4?: number;
}

export interface EuroLeagueSideDto {
  club?: EuroLeagueClubDto;
  score?: number | null;
  partials?: EuroLeaguePartialsDto;
}

export interface EuroLeagueGameDto {
  gameCode?: number;
  round?: number;
  roundName?: string;
  date?: string;
  utcDate?: string;
  localDate?: string;
  localTimeZone?: number;
  played?: boolean;
  gameStatus?: string;
  status?: string;
  local?: EuroLeagueSideDto;
  road?: EuroLeagueSideDto;
  venue?: { name?: string };
}

export interface EuroLeagueGamesResponseDto {
  data?: EuroLeagueGameDto[];
}

export interface EuroLeagueLiveHeaderDto {
  Live?: boolean;
  CodeTeamA?: string;
  CodeTeamB?: string;
  TeamA?: string;
  TeamB?: string;
  ScoreA?: number | string;
  ScoreB?: number | string;
  Quarter?: number | string;
  RemainingPartialTime?: string;
  GameTime?: string;
  Stadium?: string;
  CoachA?: string;
  CoachB?: string;
}

export interface EuroLeagueBoxTotalDto {
  FieldGoalsMade2?: number;
  FieldGoalsAttempted2?: number;
  FieldGoalsMade3?: number;
  FieldGoalsAttempted3?: number;
  FreeThrowsMade?: number;
  FreeThrowsAttempted?: number;
  TotalRebounds?: number;
  Assistances?: number;
  Steals?: number;
  BlocksFavour?: number;
  Turnovers?: number;
}

export interface EuroLeaguePlayerBoxDto {
  IsStarter?: number;
  Player?: string;
  Dorsal?: string | number;
  Points?: number;
  TotalRebounds?: number;
  Assistances?: number;
  Valuation?: number;
}

export interface EuroLeagueTeamBoxDto {
  Coach?: string;
  totr?: EuroLeagueBoxTotalDto;
  Total?: EuroLeagueBoxTotalDto;
  PlayersStats?: EuroLeaguePlayerBoxDto[];
}

export interface EuroLeagueLiveBoxscoreDto {
  Live?: boolean;
  Referees?: string;
  ByQuarter?: Record<string, number | string>[];
  Stats?: EuroLeagueTeamBoxDto[];
}

export interface TbfMatchHeaderTeamDto {
  teamName?: string;
  logo?: string;
  coachName?: string;
}

export interface TbfMatchHeaderResponseDto {
  data?: {
    faaliyetAdi?: string;
    homeTeam?: TbfMatchHeaderTeamDto;
    awayTeam?: TbfMatchHeaderTeamDto;
    matchStatus?: string;
    matchStatusId?: number;
    homeTeamScore?: number | string | null;
    awayTeamScore?: number | string | null;
    matchDateTime?: string;
    location?: string;
    mainReferee?: string;
    firstAssistantReferee?: string;
    secondAssistantReferee?: string;
    matchBroadcastChannel?: string;
  };
}

export interface TbfMatchStatResponseDto {
  data?: {
    homeTopFive?: unknown[];
    homeBenchPlayers?: unknown[];
    awayTopFive?: unknown[];
    awayBenchPlayers?: unknown[];
    homeTeamTotal?: Record<string, unknown>;
    awayTeamTotal?: Record<string, unknown>;
  };
}

export interface TsdbEventDto {
  idEvent?: string | number;
  strHomeTeam?: string;
  strAwayTeam?: string;
  strHomeTeamBadge?: string;
  strAwayTeamBadge?: string;
  intHomeScore?: string | number | null;
  intAwayScore?: string | number | null;
  dateEvent?: string;
  strTime?: string;
  strLeague?: string;
  intRound?: string | number;
  strVenue?: string;
}

export interface TsdbResponseDto {
  results?: TsdbEventDto[];
  events?: TsdbEventDto[];
}

export interface WorkerPredictionRowDto {
  room_code?: string;
  device_id?: string;
  member_id?: string;
  is_me?: boolean;
  nickname?: string;
  match_id?: string;
  home_score?: number;
  away_score?: number;
  created_at?: string;
}

export interface WorkerPredictionsResponseDto {
  predictions?: WorkerPredictionRowDto[];
}

export interface WorkerErrorResponseDto {
  error?: string;
}

export interface WorkerHealthResponseDto {
  service?: string;
}
