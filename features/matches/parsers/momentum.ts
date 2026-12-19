import type { MatchEvent, MatchMomentum, MatchStat } from "@/types";

function parseStatNumber(val: string | number): number {
  const str = String(val);
  const pctMatch = str.match(/%\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    const num = parseFloat(pctMatch[1] ?? pctMatch[2]);
    return Number.isFinite(num) ? num : 0;
  }
  const cleaned = str.replace(/[^0-9.]/g, "");
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export function computeMatchMomentum(
  stats: MatchStat[],
  events: MatchEvent[],
): MatchMomentum | null {
  if (stats.length === 0 && events.length === 0) {
    return null;
  }

  let homeWeight = 0;
  let awayWeight = 0;

  for (const stat of stats) {
    const label = stat.label.toLocaleLowerCase("tr-TR");
    const hVal = parseStatNumber(stat.homeValue);
    const aVal = parseStatNumber(stat.awayValue);
    if (hVal === 0 && aVal === 0) continue;

    if (label.includes("top kaybı")) {
      homeWeight += aVal * 2.2;
      awayWeight += hVal * 2.2;
      continue;
    }

    let multiplier = 1;
    if (label.includes("topla oynama")) multiplier = 0.45;
    else if (label.includes("isabetli şut")) multiplier = 6;
    else if (label.includes("toplam şut")) multiplier = 2.5;
    else if (label.includes("korner")) multiplier = 2;
    else if (label.includes("çeyrek")) multiplier = 1.5;
    else if (label.includes("2 sayı")) multiplier = 0.5;
    else if (label.includes("3 sayı")) multiplier = 0.5;
    else if (label.includes("serbest atış")) multiplier = 0.25;
    else if (label.includes("ribaund")) multiplier = 1.6;
    else if (label.includes("asist")) multiplier = 2.0;
    else if (label.includes("top çalma")) multiplier = 3.0;
    else if (label.includes("blok")) multiplier = 2.5;
    else if (label.includes("set")) multiplier = 1.8;
    else if (label.includes("toplam sayı")) multiplier = 0.8;
    else if (label.includes("ace") || label.includes("servis")) multiplier = 3.0;
    else if (label.includes("hücum")) multiplier = 1.2;
    else continue;

    homeWeight += hVal * multiplier;
    awayWeight += aVal * multiplier;
  }

  for (const ev of events) {
    if (ev.type === "goal") {
      if (ev.team === "home") homeWeight += 12;
      else awayWeight += 12;
    } else if (ev.type === "red-card") {
      if (ev.team === "home") awayWeight += 8;
      else homeWeight += 8;
    }
  }

  const total = homeWeight + awayWeight;
  if (total <= 0) {
    return null;
  }

  const homePercentage = Math.min(
    90,
    Math.max(10, Math.round((homeWeight / total) * 100)),
  );
  const awayPercentage = 100 - homePercentage;

  let label = "Dengeli Mücadele";
  if (homePercentage >= 58) label = "Ev Sahibi Baskın";
  else if (awayPercentage >= 58) label = "Deplasman Baskın";

  return {
    homeScore: homePercentage,
    awayScore: awayPercentage,
    homePercentage,
    label,
  };
}
