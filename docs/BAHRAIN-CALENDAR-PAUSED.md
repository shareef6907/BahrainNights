# The Bahrain Calendar scraper — PAUSED (3 Dec 2026)

**Status: PAUSED. Do not un-pause until the time, poster and dedupe work is done
and Shareef says so.**

## What it is

A scraper for `https://www.bahrain.com/en/bahrain-calendar` (Bahrain Tourism &
Exhibitions Board). It reads the calendar's own listing API and each event's
ICS export, and writes events into the `events` table with `source_name =
'bahrain_calendar'`.

## Why it is paused

Its first run published 19 events on 3 Dec 2026 and **all three data rules were
broken**:

1. **Invented times.** The source displays no time for most events, and the
   scraper wrote `00:00` anyway. "Heritage Village Festival" rendered as
   "Thursday, December 3, 2026 · 12:00 AM" with a When row reading
   "12:00 AM – 11:59 PM" — a time nobody gave us.
2. **No posters.** The artwork is hosted on `tourismbh.com`; the cards rendered
   as empty dark rectangles.
3. **Duplicates.** The dedupe key included the time, so the fabricated `00:00`
   meant a Bahrain Calendar row never matched the Platinumlist row for the same
   show. "Trevor Noah Live Comedy Show" and "Trevor Noah at Terminal 4 by Beyon"
   are both on the live events page. Same for "'Feena Nehke?' Comedy Show".

The 19 rows are **hidden** (`is_hidden = true`), not deleted, and their audit
columns are intact.

## The two layers of pause

Vercel's public API has no per-cron disable, and `vercel.json` is the only thing
that registers a schedule, so it takes two:

1. **The schedule is removed from `vercel.json`** — the job does not fire.
   The entry was `{"path": "/api/cron/bahrain-calendar", "schedule": "30 7 * * 0,4"}`
   (10:30 BHR, Sunday and Thursday).
2. **The route and the CLI both refuse to run** unless
   `BAHRAIN_CALENDAR_ENABLED=1` is set. So even if a schedule is re-registered
   by accident, nothing can be scraped or published.

## How to re-enable

1. Put the cron entry back in `vercel.json`:
   ```json
   { "path": "/api/cron/bahrain-calendar", "schedule": "30 7 * * 0,4" }
   ```
2. Set `BAHRAIN_CALENDAR_ENABLED=1` in the Vercel project environment.
3. Remove the `if (!enabled) return ...` block from
   `src/app/api/cron/bahrain-calendar/route.ts` and the matching guard in
   `scripts/sync-bahrain-calendar.ts`.
4. Un-hide the rows — **only after** the date-parity gate, the "no invented
   time" gate, the poster gate and the dedupe gate all pass.

## Files

| file | what it is |
|---|---|
| `src/lib/scrapers/bahrain-calendar.ts` | the shared core: listing API, ICS, date derivation, parity gate |
| `src/app/api/cron/bahrain-calendar/route.ts` | the cron handler (currently refuses to run) |
| `scripts/sync-bahrain-calendar.ts` | the CLI: `--dry-run`, the parity gate, publish |
| `scripts/verify-bahrain-calendar.ts` | reads the rows back and re-derives the dates |
| `scripts/hide-bahrain-calendar-events.cjs` | hides the rows (one flag, no deletion) |
| `supabase/migrations/20261203_add_raw_source_date_text.sql` | the four audit-trail columns |

## The rules it must obey before it is allowed to publish

- **Never invent a time.** No source time → store NULL. NULL renders as the
  date alone, with no time chip and no When row. Never `00:00`, never
  `12:00 AM`, never a `00:00–23:59` span, never "TBD", never a time copied
  from a sibling event. "All day" only when the source says so.
- **A poster or no poster.** The flyer is downloaded and re-hosted in our own
  storage, and our URL is what the row stores; the source URL goes in the
  audit columns. HEAD-validate before insert: 200 + an image content-type,
  retry once, then null.
- **A null image renders a branded placeholder**, never a blank card, never
  raw alt text, never a broken-image icon.
- **Dedupe on DATE + fuzzy title + venue** — not on a datetime, and not on
  exact title equality.
- **The gate asserts that what we have matches the source AND that we have not
  manufactured anything the source did not contain.** A gate that only checks
  source-vs-stored passed 10/10 while shipping invented times.

## The source, in detail

- Listing API: `https://www.bahrain.com/api/dynamicloading/allevents?categoryId=6&languageID=1&page=N&search=`
  → `{items: "<html>", totalPages, ...}`. 3 pages, 19 events.
- **The ICS export is the source of truth for dates.** The listing card
  flattens a multi-day event to one date. The detail page's own ICS gives the
  real start AND end:
  `https://www.bahrain.com/en/Category/getICSFile?articleId=<hdnArtId>&langId=1&isGoogle=true`
  → a Google Calendar TEMPLATE url whose `dates=` parameter is the range in UTC.
  `20261204T090000Z` = 2026-12-04 12:00 Bahrain.
- 11 of the 19 events are multi-day — a SECOND `date-range-wrapper` on the card.
- 1 of the 19 is a festival hub page with no `hdnArtId` and no ICS; the
  listing's own two date blocks are the only source for it.
- Bahrain is a FIXED UTC+03:00 with no DST. Never `new Date("2026-12-04")` —
  that is UTC midnight and renders as 3 December in a UTC+3 display.
- `robots.txt` is only `User-agent: *` plus a Sitemap line: nothing is disallowed.
