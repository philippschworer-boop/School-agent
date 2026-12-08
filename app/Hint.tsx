"use client";

// A short explanation under a heading, shown only on the first few visits.

import { useEffect, useState } from "react";

const SHOW_FOR = 5;

export function Hint({ id, text }: { id: string; text: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const key = `hint-${id}`;
    let seen = Number(localStorage.getItem(key) ?? "0");
    // Count each visit once, not each re-render.
    if (!sessionStorage.getItem(key)) {
      seen += 1;
      localStorage.setItem(key, String(seen));
      sessionStorage.setItem(key, "1");
    }
    setShow(seen <= SHOW_FOR);
  }, [id]);
  return show ? <p className="hint">{text}</p> : null;
}
