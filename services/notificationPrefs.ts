import { getNtfyTopic } from "@/services/fanEngagementService";
import { resolveMatchStatus } from "@/services/fixtureService";
import type {
  MatchData,
  NotificationPreferences,
  ScheduledReminderSpec,
} from "@/types";
import type { WorkerHealthResponseDto } from "@/types/api";
import { getJson, getString, setJson, setString } from "@/utils/storage";

const PREFS_KEY = "fb_notification_prefs_v1";
const DEVICE_ID_KEY = "fb_device_id_v1";
const DEVICE_SECRET_KEY = "fb_device_secret_v1";
const MATCH_REMINDERS_KEY = "fb_match_reminders_v1";
const AUTO_REMINDERS_KEY = "fb_auto_match_reminders_v1";
const NOTIF_PROMPTED_KEY = "fb_notif_prompted_v1";
const AUTO_SYNC_TS_KEY = "fb_auto_notif_sync_ts_v1";
const DEFAULT_AUTO_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;
const WORKER_FETCH_TIMEOUT_MS = 7000;

export const DEFAULT_WORKER_URL =
  process.env.EXPO_PUBLIC_WORKER_URL ||
  "https://fenerbahce-match-engine.fb-bedir.workers.dev";

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  enabled: true,
  remind60Min: true,
  remind15Min: true,
  branches: {
    Futbol: true,
    Basketbol: true,
    Voleybol: true,
  },
  events: {
    goals: true,
    cards: true,
    kickoffAndFullTime: true,
    lineups: true,
    quarterAndSetEnds: true,
  },
  workerBaseUrl: DEFAULT_WORKER_URL,
};

export function getNotificationPrefs(): NotificationPreferences {
  const stored = getJson<Partial<NotificationPreferences>>(PREFS_KEY);
  if (!stored) {
    return {
      ...DEFAULT_NOTIFICATION_PREFS,
      branches: { ...DEFAULT_NOTIFICATION_PREFS.branches },
      events: { ...DEFAULT_NOTIFICATION_PREFS.events },
    };
  }

  const rawUrl =
    typeof stored.workerBaseUrl === "string" ? stored.workerBaseUrl.trim() : "";

  return {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...stored,
    branches: {
      ...DEFAULT_NOTIFICATION_PREFS.branches,
      ...(stored.branches || {}),
    },
    events: {
      ...DEFAULT_NOTIFICATION_PREFS.events,
      ...(stored.events || {}),
    },
    workerBaseUrl: rawUrl || DEFAULT_WORKER_URL,
  };
}

export function saveNotificationPrefs(
  patch: Partial<NotificationPreferences>,
): NotificationPreferences {
  const current = getNotificationPrefs();
  const next: NotificationPreferences = {
    ...current,
    ...patch,
    branches: {
      ...current.branches,
      ...(patch.branches || {}),
    },
    events: {
      ...current.events,
      ...(patch.events || {}),
    },
    workerBaseUrl:
      patch.workerBaseUrl !== undefined
        ? patch.workerBaseUrl.trim()
        : current.workerBaseUrl,
  };
  setJson(PREFS_KEY, next);
  return next;
}

export function getOrCreateDeviceId(): string {
  const existing = getString(DEVICE_ID_KEY);
  if (existing) return existing;
  const generated = `fb-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
  setString(DEVICE_ID_KEY, generated);
  return generated;
}

export function getOrCreateDeviceSecret(): string {
  const existing = getString(DEVICE_SECRET_KEY);
  if (existing && existing.length >= 16) return existing;
  const chars =
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let secret = "fbs-";
  for (let i = 0; i < 28; i++) {
    secret += chars[Math.floor(Math.random() * chars.length)];
  }
  setString(DEVICE_SECRET_KEY, secret);
  return secret;
}

export function generatePrivateNtfyTopic(): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  let suffix = "";
  for (let i = 0; i < 12; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `fb-1907-${suffix}`;
}

export function getTrackedMatchReminders(): Record<string, string[]> {
  return getJson<Record<string, string[]>>(MATCH_REMINDERS_KEY) || {};
}

export function setTrackedMatchReminders(map: Record<string, string[]>): void {
  setJson(MATCH_REMINDERS_KEY, map);
}

export function getAutoTrackedReminders(): Record<string, string[]> {
  return getJson<Record<string, string[]>>(AUTO_REMINDERS_KEY) || {};
}

export function setAutoTrackedReminders(map: Record<string, string[]>): void {
  setJson(AUTO_REMINDERS_KEY, map);
}

export function hasPromptedNotificationPermission(): boolean {
  return getString(NOTIF_PROMPTED_KEY) === "1";
}

export function markNotificationPermissionPrompted(): void {
  setString(NOTIF_PROMPTED_KEY, "1");
}

export function shouldRunAutoNotificationSync(
  minIntervalMs: number = DEFAULT_AUTO_SYNC_INTERVAL_MS,
  nowMs: number = Date.now(),
): boolean {
  const raw = getString(AUTO_SYNC_TS_KEY);
  if (!raw) return true;
  const lastMs = parseInt(raw, 10);
  if (!Number.isFinite(lastMs)) return true;
  return nowMs - lastMs >= minIntervalMs;
}

export function markAutoNotificationSyncDone(
  nowMs: number = Date.now(),
): void {
  setString(AUTO_SYNC_TS_KEY, String(nowMs));
}

function isBranchEnabled(
  branch: string,
  prefs: NotificationPreferences,
): boolean {
  if (branch === "Futbol") return prefs.branches.Futbol;
  if (branch === "Basketbol") return prefs.branches.Basketbol;
  if (branch === "Voleybol") return prefs.branches.Voleybol;
  return true;
}

export function computeReminderTriggers(
  matches: MatchData[],
  prefs: NotificationPreferences,
  nowMs: number = Date.now(),
): ScheduledReminderSpec[] {
  if (!prefs.enabled || (!prefs.remind60Min && !prefs.remind15Min)) {
    return [];
  }

  const specs: ScheduledReminderSpec[] = [];
  const offsets: (60 | 15)[] = [];
  if (prefs.remind60Min) offsets.push(60);
  if (prefs.remind15Min) offsets.push(15);

  for (const match of matches) {
    if (resolveMatchStatus(match) !== "upcoming") continue;
    if (!match.rawDate || !isBranchEnabled(match.branch, prefs)) continue;

    const startMs = new Date(match.rawDate).getTime();
    if (Number.isNaN(startMs)) continue;

    for (const offset of offsets) {
      const fireAtMs = startMs - offset * 60 * 1000;
      if (fireAtMs <= nowMs + 60 * 1000) continue;

      specs.push({
        matchId: match.id,
        offsetMinutes: offset,
        fireAtMs,
        title:
          offset === 60
            ? "⏰ Fenerbahçe Maçı 1 Saat Sonra!"
            : "🔥 Maç Başlamak Üzere (15 Dk)",
        body: `${match.homeTeam} - ${match.awayTeam} • ${match.competition}${match.stadium ? ` (${match.stadium})` : ""}`,
      });
    }
  }

  specs.sort((a, b) => a.fireAtMs - b.fireAtMs);
  return specs.slice(0, 20);
}

function normalizeWorkerUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

async function fetchWorkerWithTimeout(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WORKER_FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function checkWorkerHealth(
  baseUrl: string,
): Promise<{ ok: boolean; message: string }> {
  const cleanUrl = normalizeWorkerUrl(baseUrl);
  if (!cleanUrl) {
    return { ok: false, message: "Worker URL girilmedi." };
  }
  try {
    const res = await fetchWorkerWithTimeout(`${cleanUrl}/health`);
    if (!res.ok) {
      return { ok: false, message: `Sunucu HTTP ${res.status} döndü.` };
    }
    const json = (await res.json()) as WorkerHealthResponseDto;
    return {
      ok: true,
      message: `✅ Maç Motoru aktif (${json.service || "fenerbahce-match-engine"})`,
    };
  } catch (err: unknown) {
    const errMessage = err instanceof Error ? err.message : "Ağ hatası";
    return {
      ok: false,
      message: `❌ Bağlantı kurulamadı: ${errMessage}`,
    };
  }
}

export async function registerDeviceWithWorker(
  prefs: NotificationPreferences,
  expoPushToken?: string | null,
  tokenError?: string,
): Promise<{ ok: boolean; message: string }> {
  const cleanUrl = normalizeWorkerUrl(prefs.workerBaseUrl);
  if (!cleanUrl) {
    return { ok: false, message: "Worker URL girilmedi." };
  }

  try {
    const res = await fetchWorkerWithTimeout(`${cleanUrl}/devices/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Device-Secret": getOrCreateDeviceSecret(),
      },
      body: JSON.stringify({
        deviceId: getOrCreateDeviceId(),
        expoPushToken: expoPushToken || null,
        ntfyTopic: getNtfyTopic(),
        prefs,
      }),
    });

    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      hasExpoPushToken?: boolean;
    } | null;

    if (!res.ok) {
      return {
        ok: false,
        message: json?.error || `Kayıt başarısız (HTTP ${res.status}).`,
      };
    }

    if (!expoPushToken && !json?.hasExpoPushToken) {
      const reason = tokenError ? ` (${tokenError})` : "";
      return {
        ok: true,
        message: `⚠️ Tercihler ve gizli ntfy kanalı kaydedildi, ancak Expo Push Token alınamadı${reason}.`,
      };
    }

    return {
      ok: true,
      message: "✅ Cihaz, Push Token ve tercihler Maç Motoruna kaydedildi!",
    };
  } catch (err: unknown) {
    const errMessage = err instanceof Error ? err.message : "Ağ hatası";
    return {
      ok: false,
      message: `❌ Kayıt hatası: ${errMessage}`,
    };
  }
}

export async function sendWorkerTestPush(
  baseUrl: string,
): Promise<{ ok: boolean; message: string }> {
  const cleanUrl = normalizeWorkerUrl(baseUrl);
  if (!cleanUrl) {
    return { ok: false, message: "Worker URL girilmedi." };
  }

  try {
    const res = await fetchWorkerWithTimeout(`${cleanUrl}/devices/test-push`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Device-Secret": getOrCreateDeviceSecret(),
      },
      body: JSON.stringify({
        deviceId: getOrCreateDeviceId(),
      }),
    });

    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      expo?: {
        attempted?: number;
        ok?: number;
        failed?: number;
        errors?: string[];
      };
      ntfy?: { attempted?: boolean; ok?: boolean };
    } | null;

    if (!res.ok) {
      return {
        ok: false,
        message: json?.error || `Test başarısız (HTTP ${res.status}).`,
      };
    }

    const expoOk = json?.expo?.ok ?? 0;
    const expoFailed = json?.expo?.failed ?? 0;
    const expoAttempted = json?.expo?.attempted ?? 0;
    const expoErr = json?.expo?.errors?.join(", ") || "";
    const ntfyOk = Boolean(json?.ntfy?.ok);

    if (expoAttempted === 0) {
      return {
        ok: ntfyOk,
        message: ntfyOk
          ? "⚠️ Sunucuda Expo Push Token yok (sadece ntfy gönderildi). Önce 'Tercihleri Eşitle'ye bas veya APK kullan."
          : "❌ Sunucuda Expo Push Token kayıtlı değil. Bildirim izni verip 'Tercihleri Eşitle'ye bas.",
      };
    }

    if (expoOk > 0) {
      return {
        ok: true,
        message: `✅ Expo Push teslim edildi (${expoOk}/${expoAttempted})${ntfyOk ? " + ntfy OK" : ""}!`,
      };
    }

    const fcmHint = expoErr.includes("InvalidCredentials")
      ? " — EAS Dashboard'da Android FCM v1 Service Account JSON eksik/hatalı!"
      : "";
    return {
      ok: false,
      message: `❌ Expo Push başarısız (${expoFailed}): ${expoErr || "Bilinmeyen hata"}${fcmHint}`,
    };
  } catch (err: unknown) {
    const errMessage = err instanceof Error ? err.message : "Ağ hatası";
    return {
      ok: false,
      message: `❌ Test hatası: ${errMessage}`,
    };
  }
}
