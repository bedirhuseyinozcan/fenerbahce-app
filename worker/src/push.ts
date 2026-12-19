import type {
  DeviceRecord,
  DiffNotificationEvent,
  Env,
  ExpoPushDispatchSummary,
  StoredPrefs,
  WorkerDiffEventType,
} from "./types";

const EXPO_TOKEN_REGEX = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/;

export function isValidExpoPushToken(token: string | null | undefined): boolean {
  return typeof token === "string" && EXPO_TOKEN_REGEX.test(token.trim());
}

export function shouldNotifyDevice(
  prefs: StoredPrefs | null,
  branch: "Futbol" | "Basketbol",
  eventType: WorkerDiffEventType,
): boolean {
  if (!prefs) return true;
  if (!prefs.enabled) return false;
  if (branch === "Futbol" && !prefs.branches?.Futbol) return false;
  if (branch === "Basketbol" && !prefs.branches?.Basketbol) return false;

  switch (eventType) {
    case "goal":
    case "var-disallowed":
      return prefs.events?.goals !== false;
    case "red-card":
      return prefs.events?.cards !== false;
    case "kickoff":
    case "halftime":
    case "fulltime":
      return prefs.events?.kickoffAndFullTime !== false;
    case "quarter-end":
      return prefs.events?.quarterAndSetEnds !== false;
    default:
      return true;
  }
}

export async function sendNtfyNotification(
  topic: string,
  evt: Pick<DiffNotificationEvent, "title" | "message" | "tags" | "type">,
): Promise<boolean> {
  if (!topic) return false;
  try {
    const res = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: "POST",
      headers: {
        Title: evt.title,
        Priority: evt.type === "goal" ? "urgent" : "high",
        Tags: evt.tags || "yellow_heart,blue_heart",
      },
      body: evt.message,
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendExpoPushBatch(
  tokens: string[],
  evt: Pick<DiffNotificationEvent, "title" | "message" | "matchId">,
): Promise<ExpoPushDispatchSummary> {
  const summary: ExpoPushDispatchSummary = {
    attempted: 0,
    ok: 0,
    failed: 0,
    errors: [],
    unregisteredTokens: [],
  };

  const validTokens = Array.from(
    new Set(tokens.map((t) => t.trim()).filter(isValidExpoPushToken)),
  );
  if (validTokens.length === 0) return summary;

  const chunkSize = 100;

  for (let i = 0; i < validTokens.length; i += chunkSize) {
    const slice = validTokens.slice(i, i + chunkSize);
    summary.attempted += slice.length;

    const messages = slice.map((to) => ({
      to,
      sound: "default",
      channelId: "match-goals",
      priority: "high",
      ttl: 300,
      title: evt.title,
      body: evt.message,
      data: {
        matchId: evt.matchId,
        route: `/mac/${evt.matchId}`,
      },
    }));

    try {
      const res = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(messages),
      });

      if (!res.ok) {
        summary.failed += slice.length;
        summary.errors.push(`HTTP ${res.status}`);
        continue;
      }

      const json: unknown = await res.json().catch(() => null);
      const rawData =
        json && typeof json === "object" && "data" in json
          ? (json as { data?: unknown }).data
          : null;
      const tickets = Array.isArray(rawData)
        ? rawData
        : rawData && typeof rawData === "object"
          ? [rawData]
          : [];

      if (tickets.length === 0) {
        summary.ok += slice.length;
        continue;
      }

      for (let idx = 0; idx < tickets.length; idx++) {
        const ticket = tickets[idx] as {
          status?: string;
          message?: string;
          details?: { error?: string };
        };
        if (ticket?.status === "ok") {
          summary.ok += 1;
        } else {
          summary.failed += 1;
          const errCode = ticket?.details?.error || "";
          const errMsg = [errCode, ticket?.message].filter(Boolean).join(": ");
          if (errMsg && summary.errors.length < 5) {
            summary.errors.push(errMsg);
          }
          if (errCode === "DeviceNotRegistered" && slice[idx]) {
            summary.unregisteredTokens.push(slice[idx]);
          }
        }
      }
    } catch (err: unknown) {
      summary.failed += slice.length;
      const msg = err instanceof Error ? err.message : "Network error";
      if (summary.errors.length < 5) summary.errors.push(msg);
    }
  }

  return summary;
}

export async function broadcastEventToSubscribers(
  env: Env,
  evt: DiffNotificationEvent,
): Promise<void> {
  const { results } = await env.DB.prepare(
    "SELECT device_id, expo_push_token, ntfy_topic, prefs_json, updated_at FROM devices",
  ).all<DeviceRecord>();

  const expoTokens: string[] = [];
  const ntfyTopics = new Set<string>();

  if (env.DEFAULT_NTFY_TOPIC) {
    ntfyTopics.add(env.DEFAULT_NTFY_TOPIC);
  }

  for (const row of results || []) {
    let parsedPrefs: StoredPrefs | null = null;
    try {
      parsedPrefs = JSON.parse(row.prefs_json) as StoredPrefs;
    } catch {
      parsedPrefs = null;
    }

    if (!shouldNotifyDevice(parsedPrefs, evt.branch, evt.type)) continue;

    if (row.expo_push_token && isValidExpoPushToken(row.expo_push_token)) {
      expoTokens.push(row.expo_push_token);
    }
    if (row.ntfy_topic) {
      ntfyTopics.add(row.ntfy_topic);
    }
  }

  const ntfyList = Array.from(ntfyTopics);
  const [expoSummary, ntfyResults] = await Promise.all([
    sendExpoPushBatch(expoTokens, evt),
    Promise.all(ntfyList.map((topic) => sendNtfyNotification(topic, evt))),
  ]);

  if (expoSummary.unregisteredTokens.length > 0) {
    await Promise.all(
      expoSummary.unregisteredTokens.map((deadToken) =>
        env.DB.prepare(
          "UPDATE devices SET expo_push_token = NULL WHERE expo_push_token = ?",
        )
          .bind(deadToken)
          .run()
          .catch(() => {}),
      ),
    );
  }

  const ntfySentCount = ntfyResults.filter(Boolean).length;
  const lastError =
    expoSummary.errors.length > 0 ? expoSummary.errors.join(" | ").slice(0, 300) : null;

  try {
    await env.DB.prepare(
      `INSERT INTO push_delivery_log (match_id, event_type, expo_sent, expo_ok, expo_err, ntfy_sent, last_error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        evt.matchId,
        evt.type,
        expoSummary.attempted,
        expoSummary.ok,
        expoSummary.failed,
        ntfySentCount,
        lastError,
        new Date().toISOString(),
      )
      .run();

    await env.DB.prepare(
      "DELETE FROM push_delivery_log WHERE id NOT IN (SELECT id FROM push_delivery_log ORDER BY id DESC LIMIT 200)",
    ).run();
  } catch {}
}
