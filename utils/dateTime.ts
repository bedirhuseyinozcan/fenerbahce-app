const HAS_TZ_REGEX = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const NAIVE_ISO_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/;
const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;

export interface EuroLeagueDateFields {
  utcDate?: string | null;
  localDate?: string | null;
  localTimeZone?: number | null;
  date?: string | null;
}

export function getIstanbulDateKey(dateObj: Date = new Date()): string {
  if (isNaN(dateObj.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Istanbul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dateObj);
  } catch {
    const ist = new Date(dateObj.getTime() + ISTANBUL_OFFSET_MS);
    return ist.toISOString().slice(0, 10);
  }
}

export function isSameIstanbulCalendarDay(
  rawDate?: string,
  now: Date = new Date(),
): boolean {
  if (!rawDate) return false;
  const target = new Date(rawDate);
  if (isNaN(target.getTime())) return false;
  return getIstanbulDateKey(target) === getIstanbulDateKey(now);
}

export function formatIstanbulDate(dateObj: Date): string {
  if (isNaN(dateObj.getTime())) return "Invalid Date";
  try {
    return dateObj.toLocaleDateString("tr-TR", {
      day: "numeric",
      month: "long",
      year: "numeric",
      weekday: "long",
      timeZone: "Europe/Istanbul",
    });
  } catch {
    const ist = new Date(dateObj.getTime() + ISTANBUL_OFFSET_MS);
    try {
      return ist.toLocaleDateString("tr-TR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        weekday: "long",
        timeZone: "UTC",
      });
    } catch {
      const months = [
        "Ocak",
        "Şubat",
        "Mart",
        "Nisan",
        "Mayıs",
        "Haziran",
        "Temmuz",
        "Ağustos",
        "Eylül",
        "Ekim",
        "Kasım",
        "Aralık",
      ];
      const days = [
        "Pazar",
        "Pazartesi",
        "Salı",
        "Çarşamba",
        "Perşembe",
        "Cuma",
        "Cumartesi",
      ];
      return `${ist.getUTCDate()} ${months[ist.getUTCMonth()]} ${ist.getUTCFullYear()} ${days[ist.getUTCDay()]}`;
    }
  }
}

export function formatIstanbulTime(dateObj: Date): string {
  if (isNaN(dateObj.getTime())) return "Invalid Date";
  try {
    const formatted = dateObj.toLocaleTimeString("tr-TR", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "Europe/Istanbul",
    });
    return formatted.replace(/^24:/, "00:");
  } catch {
    const ist = new Date(dateObj.getTime() + ISTANBUL_OFFSET_MS);
    const hh = String(ist.getUTCHours()).padStart(2, "0");
    const mm = String(ist.getUTCMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }
}

export function parseIstanbulLocalIsoToUtc(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (HAS_TZ_REGEX.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    return isNaN(parsed) ? undefined : new Date(parsed).toISOString();
  }
  const m = trimmed.match(NAIVE_ISO_REGEX);
  if (!m) return undefined;
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);
  const hh = parseInt(m[4], 10);
  const mm = parseInt(m[5], 10);
  const ss = parseInt(m[6] || "0", 10);
  const utcMs = Date.UTC(y, mo - 1, d, hh, mm, ss) - ISTANBUL_OFFSET_MS;
  const dateObj = new Date(utcMs);
  return isNaN(dateObj.getTime()) ? undefined : dateObj.toISOString();
}

export function getEuroLeagueSeasonCode(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const seasonStartYear = month >= 8 ? year : year - 1;
  return `E${seasonStartYear}`;
}

export function resolveEuroLeagueUtcDate(
  game: EuroLeagueDateFields | null | undefined,
): string | undefined {
  if (!game) return undefined;

  if (typeof game.utcDate === "string" && game.utcDate.trim()) {
    const rawUtc = game.utcDate.trim();
    const normalizedUtc = HAS_TZ_REGEX.test(rawUtc) ? rawUtc : `${rawUtc}Z`;
    if (!isNaN(Date.parse(normalizedUtc))) {
      return normalizedUtc;
    }
  }

  if (
    typeof game.localDate === "string" &&
    game.localDate.trim() &&
    typeof game.localTimeZone === "number" &&
    Number.isFinite(game.localTimeZone)
  ) {
    const rawLocal = game.localDate.trim();
    if (HAS_TZ_REGEX.test(rawLocal) && !isNaN(Date.parse(rawLocal))) {
      return rawLocal;
    }
    const m = rawLocal.match(NAIVE_ISO_REGEX);
    if (m) {
      const y = parseInt(m[1], 10);
      const mo = parseInt(m[2], 10);
      const d = parseInt(m[3], 10);
      const hh = parseInt(m[4], 10);
      const mm = parseInt(m[5], 10);
      const ss = parseInt(m[6] || "0", 10);
      const utcMs =
        Date.UTC(y, mo - 1, d, hh, mm, ss) - game.localTimeZone * 3_600_000;
      return new Date(utcMs).toISOString();
    }
  }

  if (typeof game.date === "string" && game.date.trim()) {
    const rawDate = game.date.trim();
    if (HAS_TZ_REGEX.test(rawDate) && !isNaN(Date.parse(rawDate))) {
      return rawDate;
    }
    const m = rawDate.match(NAIVE_ISO_REGEX);
    if (m) {
      const y = parseInt(m[1], 10);
      const mo = parseInt(m[2], 10);
      const d = parseInt(m[3], 10);
      const hh = parseInt(m[4], 10);
      const mm = parseInt(m[5], 10);
      const ss = parseInt(m[6] || "0", 10);
      const guessUtcMs = Date.UTC(y, mo - 1, d, hh, mm, ss);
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
        const getPart = (type: string) =>
          parseInt(parts.find((p) => p.type === type)?.value || "0", 10);
        const madridHour = getPart("hour") === 24 ? 0 : getPart("hour");
        const madridAsUtcMs = Date.UTC(
          getPart("year"),
          getPart("month") - 1,
          getPart("day"),
          madridHour,
          getPart("minute"),
          getPart("second"),
        );
        const offsetMs = madridAsUtcMs - guessUtcMs;
        return new Date(guessUtcMs - offsetMs).toISOString();
      } catch {
        return new Date(guessUtcMs - 3_600_000).toISOString();
      }
    }
  }

  return undefined;
}
