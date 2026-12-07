"use client";

// One button to subscribe to the class calendar. iPhone and Mac open it in
// Calendar; elsewhere Google Calendar adds it by URL.

import { useEffect, useState } from "react";

export function CalendarButton({ feed, label }: { feed: string; label: string }) {
  const [href, setHref] = useState(`webcal://${feed}`);
  useEffect(() => {
    const apple = /iphone|ipad|ipod|macintosh/i.test(navigator.userAgent);
    if (!apple) setHref(`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(`webcal://${feed}`)}`);
  }, [feed]);
  return (
    <a className="cal-all" href={href} target="_blank" rel="noopener noreferrer">
      📅 {label}
    </a>
  );
}
