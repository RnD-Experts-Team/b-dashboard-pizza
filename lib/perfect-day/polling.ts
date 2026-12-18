import { POLL_MS } from "./constants";

interface PollTimer {
  consumers: number;
  id: ReturnType<typeof setInterval>;
}
const timers = new Map<string, PollTimer>();

/**
 * One shared timer per key: the chip and the panel read the same list, so they
 * must not poll twice. Returns the stop function for this consumer.
 */
export function startPolling(key: string, run: () => void): () => void {
  const existing = timers.get(key);
  if (existing) existing.consumers += 1;
  else timers.set(key, { consumers: 1, id: setInterval(run, POLL_MS) });
  return () => {
    const timer = timers.get(key);
    if (!timer) return;
    timer.consumers -= 1;
    if (timer.consumers <= 0) {
      clearInterval(timer.id);
      timers.delete(key);
    }
  };
}
