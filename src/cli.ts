// Usage:
//   node src/cli.ts                          today's mail from IMAP, print the digest
//   node src/cli.ts --date 2026-12-07        a specific day
//   node src/cli.ts --days 2                 include the day before as well
//   node src/cli.ts --dir fixtures/emails    read .eml files instead of IMAP
//   node src/cli.ts --list                   only list the messages that would be read (no model call)
//   node src/cli.ts --json out.digest.json   also write the guarded extraction
//   node src/cli.ts --send                   also email the digest (needs SMTP_* and DIGEST_TO)

import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import nodemailer from "nodemailer";
import { loadConfig, loadEnvFile } from "./config.ts";
import { addDays, isIsoDate, localDate } from "./dates.ts";
import { loadFromDir, loadFromImap, type Window } from "./ingest/sources.ts";
import { buildDigest } from "./run.ts";

loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));

const { values } = parseArgs({
  options: {
    date: { type: "string" },
    days: { type: "string", default: "1" },
    dir: { type: "string" },
    send: { type: "boolean", default: false },
    json: { type: "string" },
    list: { type: "boolean", default: false },
  },
});

const cfg = loadConfig();
const digestDate = values.date ?? localDate(new Date(), cfg.family.timeZone);
if (!isIsoDate(digestDate)) throw new Error(`--date must be YYYY-MM-DD, got "${digestDate}"`);
const days = Math.max(1, Number(values.days) || 1);
const window: Window = { from: addDays(digestDate, -(days - 1)), to: digestDate, timeZone: cfg.family.timeZone };

let messages;
if (values.dir) messages = await loadFromDir(values.dir, window, cfg.senders);
else if (cfg.imap) messages = await loadFromImap(cfg.imap, window, cfg.senders);
else throw new Error("No source: pass --dir <folder of .eml files> or set IMAP_USER and IMAP_PASSWORD.");

if (values.list) {
  for (const m of messages) console.log(`${m.sentAt}  ${m.kind.padEnd(9)}  ${m.from}  |  ${m.subject}`);
  console.log(`${messages.length} message(s) between ${window.from} and ${window.to} (${window.timeZone}).`);
  process.exit(0);
}

const digest = await buildDigest(digestDate, cfg.family, messages, { backend: cfg.backend, model: cfg.model });
console.log(digest.subject);
console.log("");
console.log(digest.text);
for (const n of digest.notes) console.error(`guard: ${n}`);

if (values.json) await writeFile(values.json, JSON.stringify(digest.extraction, null, 2));

if (values.send) {
  if (!cfg.smtp) throw new Error("--send needs SMTP_USER, SMTP_PASSWORD and DIGEST_TO.");
  const transport = nodemailer.createTransport({
    host: cfg.smtp.host,
    port: cfg.smtp.port,
    secure: cfg.smtp.port === 465,
    auth: { user: cfg.smtp.user, pass: cfg.smtp.password },
  });
  await transport.sendMail({ from: cfg.smtp.from, to: cfg.smtp.to, subject: digest.subject, text: digest.text });
  console.error(`Sent to ${cfg.smtp.to.join(", ")}.`);
}
