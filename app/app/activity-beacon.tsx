"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { logPageView } from "@/app/actions/activity";

type Hints = Navigator & { userAgentData?: { platform?: string; mobile?: boolean } };

// Tells the activity log which page was opened. Runs only in the browser, on real visits, never on prefetches.
export function ActivityBeacon() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const first = useRef(true);

  useEffect(() => {
    const nav = navigator as Hints;
    const client = {
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      languages: navigator.languages?.slice(0, 5) ?? [navigator.language],
      screen: `${screen.width}x${screen.height}`,
      window: `${innerWidth}x${innerHeight}`,
      pixelRatio: devicePixelRatio,
      touch: navigator.maxTouchPoints > 0,
      platform: nav.userAgentData?.platform ?? null,
      mobile: nav.userAgentData?.mobile ?? null,
      // Where they came from, on the first page of a visit only.
      referrer: first.current ? document.referrer || null : null,
    };
    first.current = false;
    logPageView(search ? `${pathname}?${search}` : pathname, client).catch(() => {});
  }, [pathname, search]);

  return null;
}
