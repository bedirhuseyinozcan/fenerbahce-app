export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

export function scheduleIdleWork(task: () => void, delayMs: number = 16): () => void {
  const timer = setTimeout(() => {
    try {
      task();
    } catch {}
  }, delayMs);

  return () => {
    clearTimeout(timer);
  };
}
