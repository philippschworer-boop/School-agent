/** "MS-B · Prins Henriks Skole", from CLASS_NAME and SCHOOL_NAME. */
export function classTitle(): string {
  const cls = process.env.CLASS_NAME?.trim() || "MS-B";
  const school = process.env.SCHOOL_NAME?.trim() || "Prins Henriks Skole";
  return `${cls} · ${school}`;
}
