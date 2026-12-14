// A short email to the person who runs the app when the evening reminder
// didn't go out, so nobody has to check. Uses the SMTP settings if there are
// any, otherwise the Gmail account the app already reads (same app password).

import nodemailer from "nodemailer";
import type { Config } from "./config.ts";

export async function sendAlert(cfg: Config, subject: string, text: string): Promise<boolean> {
  const via = cfg.smtp
    ? { host: cfg.smtp.host, port: cfg.smtp.port, user: cfg.smtp.user, pass: cfg.smtp.password, to: cfg.smtp.to }
    : cfg.imap && /gmail|googlemail/i.test(cfg.imap.host)
      ? { host: "smtp.gmail.com", port: 465, user: cfg.imap.user, pass: cfg.imap.password, to: [cfg.imap.user] }
      : null;
  if (!via) return false;
  try {
    const transport = nodemailer.createTransport({ host: via.host, port: via.port, secure: via.port === 465, auth: { user: via.user, pass: via.pass } });
    await transport.sendMail({ from: via.user, to: via.to, subject: `LFPH Digest: ${subject}`, text: `${text}\n\n${process.env.APP_URL ?? "https://schoolagentphlf.vercel.app"}` });
    return true;
  } catch (e) {
    console.error("Alert email failed:", e instanceof Error ? e.message : e);
    return false;
  }
}

/** Why the evening reminder needs a human, or null when all is well. */
export function alertReason(r: { kind: string | null; pushed: number; phones: number; problems: string[] }): string | null {
  if (!r.kind || r.phones === 0) return null;
  if (r.pushed === 0) return `Tonight's reminder reached none of the ${r.phones} phone(s).${r.problems.length ? ` Problems: ${r.problems.join("; ")}` : ""}`;
  return null;
}
