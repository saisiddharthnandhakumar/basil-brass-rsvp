# Basil & Brass RSVP desk

**Live app:** https://basil-brass-rsvp-flax.vercel.app

Basil & Brass (an events agency in Pune) gets the final headcount wrong for about one event in three, and the caterer over-orders each time. This app takes over the RSVP chase. The host uploads one event's guest list. Every guest is emailed through Gmail, reminded, and asked to clarify if needed. Their free-text replies are read by Gemini. When the RSVP window closes, the host gets **one email with the subject `[EV-xx] Final headcount`**. The system talks to guests and the host only, never the caterer.

## Input

One `.xlsx` file per event, in the [template format](public/BasilBrass_Input_Template.xlsx):

| Sheet | Columns |
|---|---|
| `Guests` | `guest_id`, `name`, `email`, `vip` (Yes/No) |
| `Event` (one row) | `event_id`, `event_name`, `venue_capacity`, `host_email`, `reminder_gap_minutes`, `rsvp_window_minutes` |

Upload it on the home page, or with a script:

```bash
curl -X POST -F "file=@guests.xlsx" https://basil-brass-rsvp-flax.vercel.app/api/runs
```

- **Accepted:** `201 {"status":"accepted","runId":…,"closesAt":…,"statusUrl":…}`
- **Invalid file:** `400 {"status":"rejected","errors":[{"code","message","sheet","row","guestId"}]}`. No guest is emailed. If the file names a valid host, the host is emailed the list of fixes.
- `GET /api/runs/:id`: live state, per-guest status and `finalReport` once closed.
- `POST /api/runs/:id/tick`: check the inbox now (safe to call any time).
- `GET /api/health`: database, Gmail and Gemini checks, without sending anything.

## What happens to each guest

| Situation | What the system does |
|---|---|
| Upload | One invite per guest asking: coming? bringing anyone, how many? dietary needs? |
| No reply | A reminder after `reminder_gap_minutes`, a second after twice the gap. At most 2, and only if they fit before the window closes. If the engine falls behind, one reminder is sent, not two back to back. |
| "Maybe" / unclear / plus-one count unclear | **One** clarifying email. Still unclear after it, or no answer to it, means `DECLINED`. |
| Declines | Never emailed again. |
| "Stop" / "unsubscribe" | Never emailed again. Counted as declined, unless they also said yes. |
| Changes their mind before close | The latest clear reply wins. A later "thanks!" doesn't undo a yes. |
| Auto-reply / out of office | Ignored; doesn't count as a reply. |
| Bounce | Reminders stop and the guest ends as `NO_REPLY`. |
| Reply after the window | Ignored. |
| Over capacity | Plus-ones take seats and a party is seated whole or not at all. VIPs go first, then everyone else in reply order. A smaller later party can take seats a larger one couldn't fit. Everyone who doesn't fit is emailed that they're on the waitlist. |
| VIP never replied | Not counted. The host gets `[EV-xx] ESCALATION [Gxxx]` at close, before the final report. |

Final report body (exact format):

```
G001 | ATTENDING | 2
G002 | DECLINED | 0
G003 | WAITLISTED | 0
G004 | NO_REPLY | 0

Total headcount: 2 (including plus-ones)

Dietary requirements:
Vegetarian: 1
```

Every email subject starts with the event ID, e.g. `[EV-01]`.

### Rejected files

These are all checked before anything is sent:
- not `.xlsx`, empty, or unreadable
- over 4 MB
- missing `Guests` or `Event` sheet
- missing columns
- empty guest list
- a guest with no email, or an invalid email
- missing or duplicate `guest_id`
- duplicate guest emails
- a `vip` value that isn't Yes/No
- no event row, or more than one
- missing `event_id`
- missing or invalid `host_email`
- a capacity, gap or window that isn't a positive number

A window over 120 minutes, or a gap at least as long as the window, is accepted with a warning.

## How it's built

- **Next.js 16 (App Router) on Vercel.** The UI is the upload page and a live run dashboard.
- **Vercel Workflow:** one durable workflow per upload. Each iteration runs one idempotent `advanceRun` step ([lib/engine.ts](lib/engine.ts)), which sends what's due, reads the inbox and closes out the run. Between iterations the workflow sleeps without compute.
- **Gmail API** over plain `fetch` ([lib/gmail.ts](lib/gmail.ts)). For privacy, a message is opened only if it's in a guest's thread, from a guest's address, or a bounce. Other mail in the mailbox is skipped by its ID alone.
- **Gemini** (AI SDK, structured output) reads replies ([lib/classify.ts](lib/classify.ts)), treating each reply as data so instructions inside it are ignored. Keyword rules take over if Gemini is unavailable.
- **Neon Postgres** with Drizzle ([lib/db/schema.ts](lib/db/schema.ts)). Every send is guarded by a conditional update, and each inbound message is claimed once, so retries never double-send.
- **Pure close-out logic:** [lib/allocate.ts](lib/allocate.ts) and [lib/report.ts](lib/report.ts), unit tested.

## Run locally

```bash
npm install
cp .env.example .env.local    # fill in, or: vercel env pull .env.local
npm run db:push               # create tables
npm run dev
npm test                      # 43 unit tests
npm run samples you@gmail.com # write sample valid/invalid rosters to samples/
```

Gmail OAuth: create a Google Cloud project, enable the Gmail API, and publish the OAuth consent screen (External, In production). Create a Web client with the redirect URI `https://developers.google.com/oauthplayground`, then get a refresh token in the OAuth Playground for scope `https://www.googleapis.com/auth/gmail.modify`.
