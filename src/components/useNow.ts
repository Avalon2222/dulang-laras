"use client";

import { useEffect, useState } from "react";

/**
 * The current time, or null before the page has loaded in the browser. Anything that
 * depends on "today" waits for it, so the server and the browser never disagree.
 */
export function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock is only known in the browser
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
