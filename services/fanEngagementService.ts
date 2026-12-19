import { resolveMatchStatus } from "@/services/fixtureService";
import type { MatchData, PredictionData } from "@/types";
import { getJson, getString, setJson, setString } from "@/utils/storage";
import { Linking } from "react-native";

const PREDICTIONS_KEY = "fb_fan_predictions_v1";
const NTFY_TOPIC_KEY = "fb_ntfy_topic_v1";
const LEGACY_SHARED_NTFY_TOPIC = "fenerbahce-canli-1907";

function createPrivateTopicFallback(): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  let suffix = "";
  for (let i = 0; i < 12; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `fb-1907-${suffix}`;
}

export function getSavedPredictions(): Record<string, PredictionData> {
  return getJson<Record<string, PredictionData>>(PREDICTIONS_KEY) || {};
}

export function getPredictionForMatch(matchId: string): PredictionData | null {
  const all = getSavedPredictions();
  return all[matchId] || null;
}

export function savePredictionForMatch(
  matchId: string,
  homeScore: number,
  awayScore: number,
): PredictionData {
  const all = getSavedPredictions();
  const entry: PredictionData = {
    matchId,
    homeScore,
    awayScore,
    createdAt: new Date().toISOString(),
  };
  all[matchId] = entry;
  setJson(PREDICTIONS_KEY, all);
  return entry;
}

export function evaluatePredictionResult(
  prediction: PredictionData | null,
  match: Pick<MatchData, "status" | "homeScore" | "awayScore">,
): {
  status: "exact" | "outcome" | "miss" | "pending";
  points: 0 | 1 | 3;
} {
  if (
    !prediction ||
    resolveMatchStatus(match) !== "finished" ||
    match.homeScore == null ||
    match.awayScore == null
  ) {
    return { status: "pending", points: 0 };
  }

  const actualH = parseInt(String(match.homeScore), 10);
  const actualA = parseInt(String(match.awayScore), 10);
  if (Number.isNaN(actualH) || Number.isNaN(actualA)) {
    return { status: "pending", points: 0 };
  }

  if (actualH === prediction.homeScore && actualA === prediction.awayScore) {
    return { status: "exact", points: 3 };
  }

  const predDiff = Math.sign(prediction.homeScore - prediction.awayScore);
  const actualDiff = Math.sign(actualH - actualA);
  if (predDiff === actualDiff) {
    return { status: "outcome", points: 1 };
  }

  return { status: "miss", points: 0 };
}

export function calculatePredictionStats(matches: MatchData[]): {
  totalPredictions: number;
  exactHits: number;
  correctOutcomes: number;
  totalPoints: number;
} {
  const all = getSavedPredictions();
  let totalPredictions = 0;
  let exactHits = 0;
  let correctOutcomes = 0;
  let totalPoints = 0;

  Object.values(all).forEach((pred) => {
    totalPredictions += 1;
    const match = matches.find((m) => m.id === pred.matchId);
    if (!match) return;

    const evaluated = evaluatePredictionResult(pred, match);
    if (evaluated.status === "exact") {
      exactHits += 1;
      totalPoints += evaluated.points;
    } else if (evaluated.status === "outcome") {
      correctOutcomes += 1;
      totalPoints += evaluated.points;
    }
  });

  return { totalPredictions, exactHits, correctOutcomes, totalPoints };
}

export function getNtfyTopic(): string {
  const stored = getString(NTFY_TOPIC_KEY);
  if (stored && stored !== LEGACY_SHARED_NTFY_TOPIC) {
    return stored;
  }
  const generated = createPrivateTopicFallback();
  setString(NTFY_TOPIC_KEY, generated);
  return generated;
}

export function setNtfyTopic(topic: string): void {
  const cleaned = topic.trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!cleaned || cleaned === LEGACY_SHARED_NTFY_TOPIC) {
    setString(NTFY_TOPIC_KEY, createPrivateTopicFallback());
    return;
  }
  setString(NTFY_TOPIC_KEY, cleaned);
}

export async function sendTestNtfyNotification(
  customMessage?: string,
): Promise<boolean> {
  const topic = getNtfyTopic();
  try {
    const res = await fetch(`https://ntfy.sh/${topic}`, {
      method: "POST",
      headers: {
        Title: "Fenerbahce Canli Skor",
        Priority: "high",
        Tags: "soccer,yellow_heart,blue_heart",
      },
      body:
        customMessage ||
        "GOOOL! 67' Fenerbahçe 2 - 1 (Canlı bildirim kanalı aktif!)",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function openNtfySubscription(): void {
  const topic = getNtfyTopic();
  Linking.openURL(`https://ntfy.sh/${topic}`);
}
