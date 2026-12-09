# School agent

Reads the day's school emails and ClassDojo posts and writes an evening digest:
what to prepare for tomorrow, questions only a parent can answer, what is
coming up, and a recap of today.

This first version is **read-only**. It reads one mailbox, calls Claude once,
and prints (or emails) the digest. It also works out which calendar events it
*would* add or update and lists them under "Calendar (dry run)", but it never
writes to a calendar.

```
School: 2 things for Tuesday, 2 questions

TOMORROW, TUE 8 DEC
Mia:
  [ ] Bring: Pack PE kit
  [ ] Bring: Return library book

NEEDS YOUR ANSWER (not scheduled)
- Leo: When is "Bring empty cardboard box" needed?
    "sometime soon" (ClassDojo: Acorns)

COMING UP
- Wed 9 Dec: Mia: Sign: Sign and return trip consent slip
- Wed 9 Dec: Mia: Pay: Pay £8.00 trip contribution on ParentPay
- Thu 10 Dec: Mia: Year 3 trip to the Science Museum 08:45-15:15
- Fri 11 Dec: Leo: Christmas jumper day

TODAY
- Mia: Oak Class did fractions; Mrs Patel praised the work.

CALENDAR (dry run, nothing was written)
- would add: Thu 10 Dec Mia: Year 3 trip to the Science Museum
- left alone: Fri 11 Dec Leo: Christmas jumper day, already on the calendar as "Leo christmas jumper", which the agent did not create
```

(Rendered from the fixtures in `fixtures/emails` with a stubbed model response.)

## How it works

```
src/ingest/sources.ts   IMAP (read-only) or a folder of .eml files → messages for the day
src/ingest/normalize.ts parse, strip quotes/signatures, tag ClassDojo, filter to school senders
src/schema.ts           the strict JSON the model must return (today, prep, calendar, needs_confirmation)
src/prompt.ts           system prompt + the day's messages, each with an id the output must cite
src/extract.ts          one structured-output call to Claude Opus 5.5 (API) ...
src/claude-code.ts      ... or the same call through `claude -p` on your subscription
src/guard.ts            deterministic checks on the model's output (see below)
src/calendar/plan.ts    create / update / leave-alone plan against existing events (dry run)
src/digest.ts           plain-text digest
src/cli.ts              command line entry point
```

### Guardrails

Code enforces these rules, whatever the model returns:

- Every item must cite a message that was actually in the input, or it is dropped.
- An item whose date is unclear, or falls before the message was sent (a
  mis-resolved "Friday"), loses its date and becomes a question under
  "Needs your answer". It is never put on the calendar.
- Calendar plan: events the agent creates carry `[School Agent]` and a stable
  key from date + child + topic. It only ever updates events with that tag.
  When the calendar already has a similar event on the same day that the agent
  did not create, it leaves it alone.
- `CALENDAR_SYNC_ENABLED=true` is refused until calendar writes are built and
  tested on a separate calendar.

## ClassDojo

ClassDojo has no API for parents, so it comes in by email. Any of these works,
and they can be mixed:

1. **ClassDojo's own emails.** ClassDojo emails parents who use only the
   website; parents signed in to the app get push notifications instead, and
   it does not do both. Mail from `@classdojo.com` is always treated as school mail.
2. **Forwarding rule.** If those notifications land somewhere else, forward
   them to the mailbox the agent reads.
3. **Phone bridge (Android).** MacroDroid or Tasker can catch the ClassDojo
   push notification and email its text with `ClassDojo` in the subject
   (for example `ClassDojo: Acorns`). iPhone automations cannot read other
   apps' notifications, so on iPhone use option 1 or the scraper below.

Email notifications often carry only the start of a long post. The prompt tells
the model not to fill in the rest. A Playwright scraper for full posts can come
later if the snippets turn out to be too short.

## Setup

Needs Node 22.18 or newer.

```sh
npm ci
cp .env.example .env    # then fill it in
```

The model, one of three ways:

- **Your Claude subscription (default).** Install [Claude Code](https://code.claude.com),
  run `claude` once and log in. The agent calls `claude -p` with no tools, the
  messages in the prompt, and the same JSON schema. Nothing else to configure.
- **The API.** Set `ANTHROPIC_API_KEY` in `.env` (or run `ant auth login`), and
  it calls Claude Opus 5.5 directly. Billed per use on the Claude Console.
- **Gemini (paid tier, cheapest model first).** Set `GEMINI_API_KEY` from
  [Google AI Studio](https://aistudio.google.com/apikey). It wins over the others
  when set, and uses `gemini-3.1-flash-lite` (the cheapest) unless `GEMINI_MODEL` says otherwise. It retries that model
  for about 40 seconds before falling back to pricier ones (3.5 Flash-Lite, 3 Flash Preview, 3.5 Flash). Billing must be on: EU terms require the paid tier for an app other people use.
  Force a choice with `LLM_BACKEND=api|claude-code|gemini`.

For Gmail, turn on IMAP, create an App Password, and ideally add a filter that
labels school and ClassDojo mail `School`, then set `IMAP_MAILBOX=School`. The
agent opens the mailbox read-only and never marks anything as read. In a label,
every email counts as school mail; `SCHOOL_SENDERS` only filters `INBOX`.

The agent remembers between runs (`memory/` in the Blob store): every dated
to-do and event still ahead, open questions, and which emails it has read. The
first run reads the last 31 days; later runs only send new emails to the model,
and the digest shows everything coming up in the next three weeks, so a plan
the teacher sent two weeks ago still shows on the day. Past items drop off.

`FAMILY_RULES` holds your own routines in plain words, for example "Every
school day the children bring morning fruit and an afternoon snack; never list
either. On a day with a birthday in class, add one to-do with the exact text
'Only afternoon snack (birthday)'." Give the exact wording you want to see, or
the model words it its own way. It applies a rule when a message triggers one.

PDF and plain-text attachments are read and passed on with their email. Images
and scanned PDFs can't be read; the digest lists them so you can check them.

## Web app on Vercel

The same pipeline runs as a small Next.js app, so nothing has to run on your
computer:

- `/` shows the latest digest (tomorrow's checklist, questions, coming up,
  today, calendar dry run) and the past days, behind one family password.
- "Run now" reads a day's mail and stores a new digest.
- Vercel Cron calls `/api/cron` at 17:00 UTC on weekdays, which is 6 PM in
  Copenhagen in winter and 7 PM in summer, and emails the digest if SMTP is set.

On Vercel the model call goes through an API key (`GEMINI_API_KEY` or
`ANTHROPIC_API_KEY`), because there is no logged-in Claude Code there.

Setup in the Vercel project:

1. Storage → Create → Blob, choose **private**, and connect it to the project.
2. Settings → Environment Variables: `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`, `APP_PASSWORD`,
   `CRON_SECRET` (any long random string), `TIMEZONE`, `CHILDREN`,
   `IMAP_USER`, `IMAP_PASSWORD`, `IMAP_MAILBOX`, `SCHOOL_SENDERS`, and
   optionally `SMTP_USER`, `SMTP_PASSWORD`, `DIGEST_TO`, `APP_URL`.
3. Redeploy. Cron jobs only run on the production deployment.

Locally, `npm run dev` runs the same app and stores digests in `.data/`.

## Run from the command line

```sh
node src/cli.ts --list                        # which messages it would read today (no model call)
node src/cli.ts                               # today's digest
node src/cli.ts --date 2026-12-07 --days 2    # a past day, plus the day before
node src/cli.ts --dir fixtures/emails --date 2026-12-07   # from .eml files
node src/cli.ts --json out.digest.json        # also save the checked JSON
node src/cli.ts --send                        # also email it (SMTP_* and DIGEST_TO)
```

To get it every evening, schedule `node src/cli.ts --send` with cron, launchd
or Task Scheduler at around 6pm.

## Tests

```sh
npm test
npm run typecheck
```

The tests use the fixtures in `fixtures/emails` (made-up school, made-up
children) and a stubbed model, so they need no key and no network.

## Next

1. Run it against 5–10 real days and compare with what actually happened.
2. Calendar sync to a separate test calendar: read existing events, apply the
   plan from `src/calendar/plan.ts`, then move to the family calendar once
   de-duplication holds up.

## Phone reminders

The app can be added to a phone's home screen and send reminders through Web
Push: tomorrow's plan at 6 PM (after the evening run) and a nudge before 7 AM, only
on days with something special. Turn them on in the app under "Reminders on
this phone". On iPhone, add the page to the home screen from Safari first
(Share, Add to Home Screen) and turn reminders on from there. The push keys are
made on first use and kept in the Blob store, so there is nothing to configure.

## Sharing with the class

One deployment serves one class. The owner logs in with `APP_PASSWORD` and
finds an "Invite the class" card with a link to share in the parents' group.
Parents open it, choose English or French, and type their child's first name;
two parents typing the same name share one family. Each family has its own
ticks and reminders and sees, besides the class news, only the items about its
own child. After each run the digest is translated to French once (Gemini).

For other parents, point the app at a mailbox that only gets school emails: a
separate Gmail account that your own Gmail forwards school emails to (Settings,
Forwarding, plus a filter on the school's address), with `IMAP_USER`,
`IMAP_PASSWORD` (an app password) and `IMAP_MAILBOX=INBOX`.

## Photos, moved dates, sources and calendar

- Photos and scanned PDFs attached to a school email are sent to Gemini with that email, so a flyer or a photographed letter is read too. They are never stored.
- When an email moves something announced earlier, the newest email wins: the old date is dropped. The model is shown what earlier emails announced so it can spot a change.
- On Sunday evening the phone reminder is an overview of the week ahead instead of just Monday.
- Tap ⓘ next to any item to see the teacher's own sentence and which email it came from.
- "Add to calendar" on each event opens it in the phone's calendar (an .ics file from `/api/ics`).

## Canteen menu and school holidays

Each evening run checks the school's canteen page (`CANTEEN_URL`, default the LFPH page). When the menu PDF or this school year's calendar PDF changes, Gemini reads it once and the result is kept in Blob (`school/`). The menu shows tomorrow's lunch and the next days; the calendar's holidays make "tomorrow" skip them, keep reminders quiet during breaks, send a short "holidays" note on the last day and "Back to school tomorrow" the evening before school starts again. `CLASS_NAME` and `SCHOOL_NAME` set the page title.
