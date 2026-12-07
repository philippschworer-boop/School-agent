"use client";

import { useState, useTransition } from "react";
import { setDone } from "./actions.ts";

/** A checkbox whose state is saved, so a ticked item stays ticked on reload and on other devices. */
export function CheckBox({ id, initial }: { id: string; initial: boolean }) {
  const [checked, setChecked] = useState(initial);
  const [, start] = useTransition();
  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => {
        const next = e.target.checked;
        setChecked(next);
        start(async () => {
          if (!(await setDone(id, next))) setChecked(!next);
        });
      }}
    />
  );
}
