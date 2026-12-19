import { beforeEach, describe, expect, it, vi } from "vitest";
import { yieldToMain } from "@/utils/performance";
import {
  clearMemoryStorage,
  getPersistedEnvelope,
  setJson,
  setPersistedEnvelopeDeferred,
} from "@/utils/storage";

describe("storage persisted envelopes & performance helpers", () => {
  beforeEach(() => {
    clearMemoryStorage();
  });

  it("reads legacy raw arrays as envelopes with updatedAt 0 for backwards compatibility", () => {
    setJson("legacy_fixtures", [{ id: "1" }, { id: "2" }]);
    const env = getPersistedEnvelope<{ id: string }[]>("legacy_fixtures");
    expect(env).not.toBeNull();
    expect(env?.data).toHaveLength(2);
    expect(env?.updatedAt).toBe(0);
  });

  it("updates in-memory store immediately on deferred write so read-after-write never sees stale data", async () => {
    vi.useFakeTimers();
    try {
      const ts = 1_765_000_000_000;
      setPersistedEnvelopeDeferred("env_key", ["a", "b"], ts);
      expect(getPersistedEnvelope<string[]>("env_key")).toEqual({
        data: ["a", "b"],
        updatedAt: ts,
      });

      vi.advanceTimersByTime(60);
      const env = getPersistedEnvelope<string[]>("env_key");
      expect(env).toEqual({ data: ["a", "b"], updatedAt: ts });
    } finally {
      vi.useRealTimers();
    }
  });

  it("coalesces repeated deferred writes to the same key", () => {
    vi.useFakeTimers();
    try {
      setPersistedEnvelopeDeferred("coalesce_key", [1], 1000);
      setPersistedEnvelopeDeferred("coalesce_key", [1, 2, 3], 2000);
      vi.advanceTimersByTime(60);
      expect(getPersistedEnvelope<number[]>("coalesce_key")).toEqual({
        data: [1, 2, 3],
        updatedAt: 2000,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("yieldToMain resolves asynchronously on the next macrotask", async () => {
    let resolved = false;
    const p = yieldToMain().then(() => {
      resolved = true;
    });
    expect(resolved).toBe(false);
    await p;
    expect(resolved).toBe(true);
  });
});
