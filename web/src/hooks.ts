import { useEffect, useState } from "react";

/** Seconds since an ISO timestamp, ticking while `active` is true. */
export function useElapsed(startedAt: string | null, active: boolean): number {
  const [, force] = useState(0);

  useEffect(() => {
    if (!active || !startedAt) return undefined;
    const timer = window.setInterval(() => force((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [active, startedAt]);

  if (!startedAt) return 0;
  const started = Date.parse(startedAt);
  if (Number.isNaN(started)) return 0;
  return Math.max(0, Date.now() - started);
}
