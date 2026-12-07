// Usage:
//   node src/cli.ts                          today's mail from IMAP, print the digest
//   node src/cli.ts --date 2026-12-07        a specific day
//   node src/cli.ts --days 2                 include the day before as well
//   node src/cli.ts --dir fixtures/emails    read .eml files instead of IMAP
//   node src/cli.ts --list                   only list the messages that would be read (no model call)
//   node src/cli.ts --json out.digest.json   also write the stored record (extraction, plan, message list)
//   node src/cli.ts --send                   also email the digest (needs SMTP_* and DIGEST_TO)

import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadConfig, loadEnvFile } from "./config.ts";
import { isIsoDate, localDate } from "./dates.ts";
import { loadMessages, runDigest, windowFor } from "./pipeline.ts";
import { sendDigestEmail } from "./send.ts";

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

if (values.list) {
  const window = windowFor(digestDate, days, cfg.family.timeZone);
  const messages = await loadMessages(cfg, window, values.dir);
  for (const m of messages) console.log(`${m.sentAt}  ${m.kind.padEnd(9)}  ${m.from}  |  ${m.subject}`);
  console.log(`${messages.length} message(s) between ${window.from} and ${window.to} (${window.timeZone}).`);
  process.exit(0);
}

const record = await runDigest(cfg, digestDate, { days, dir: values.dir });
console.log(record.subject);
console.log("");
console.log(record.text);
for (const n of record.notes) console.error(`guard: ${n}`);

if (values.json) await writeFile(values.json, JSON.stringify(record, null, 2));

if (values.send) {
  if (!cfg.smtp) throw new Error("--send needs SMTP_USER, SMTP_PASSWORD and DIGEST_TO.");
  await sendDigestEmail(cfg.smtp, record.subject, record.text);
  console.error(`Sent to ${cfg.smtp.to.join(", ")}.`);
}
