# PROGRESS — Dec 3 Job (Homepage Rebuild / Poster Fix / Protected Code / Site Health / Bahrain Calendar)

**OWNER: Premiera agent, from 3 Dec 2026. Nova stands down on BahrainNights homepage,
cinema poster, site-health and Bahrain Calendar work until this file says COMPLETE.**

**Worktree:** `/Users/shareefali/bn-dec03`
**Branch:** `nova/dec03-homepage-rebuild` (ADOPTED from Nova — same branch, same PR #133. No parallel branch created.)
**Base:** `origin/main` @ `cb5f1e4`
**Started:** 2026-12-03 08:33 BHR
**Premiera takeover:** 2026-12-03, resuming at Phase 4 (Phases 1-3 were complete when Nova's
context overflowed; her uncommitted Phase 4 work was reviewed and adopted, not rewritten).

> Resume rule: on restart, read this file and continue from the last completed phase.
> Do NOT restart from Phase 1.

## ✅ JOB STATUS: COMPLETE (3 Dec 2026)
**OWNER: Premiera agent, from 3 Dec 2026. Nova stands down on BahrainNights homepage,
cinema poster, site-health and Bahrain Calendar work until this file says COMPLETE.**

All six phases are done. Everything is on branch `nova/dec03-homepage-rebuild`, PR #133,
pushed. **The one thing left for Shareef is the merge** — see "THE MERGE QUESTION" at the
bottom of this file. Do NOT restart any phase from Phase 1.

| Phase | Status | Commit |
|---|---|---|
| 1 — freeze trailer code | ✅ COMPLETE | 39a7475 (pre-existing, adopted) |
| 2 — homepage layout | ✅ COMPLETE | 7dafb64 (pre-existing, adopted) |
| 3 — poster guarantee | ✅ COMPLETE | be1e19d + 70ba9ad (pre-existing, adopted) |
| 4 — homepage speed | ✅ COMPLETE | 04cb246 · LCP 2000 ms → 540 ms |
| 5 — site-health + daily duty | ✅ COMPLETE | 523eef3 |
| 6 — Bahrain Calendar scraper | ✅ COMPLETE | 66944ed + 756d61a |

Commits pushed this session: `703816f` (claim) · `04cb246` (Phase 4) · `523eef3` (Phase 5)
· `66944ed` (Phase 6) · `756d61a` (tourismbh.com remotePatterns fix).

## THE MERGE QUESTION (for Shareef)
PR #133 is **MERGEABLE** but its mergeStateStatus is **BLOCKED**, because `content-gate` and
`hero-picture-gate` die with `startup_failure` at 0s on the GitHub side (runs 47099448610 /
47099446323). `Vercel` and `Vercel Preview Comments` **PASS**. The workflow files are
byte-identical to the versions that passed on 2 Dec, so this is a runner problem, not a
code problem. Per the brief the gates were not rewritten and were not rerun in a loop.
**Shareef's decision: admin-merge past branch protection, or fix the GitHub-side runner.**

**THIS MATTERS NOW:** the 19 Bahrain Calendar events went live in the database, and their
artwork is hosted on `tourismbh.com`, which was NOT in `next.config.ts`'s
`images.remotePatterns`. Until PR #133 merges, the Next image optimizer answers **400** for
every one of those images on the live site — the events show with broken images, and the
homepage LCP regressed to 4584 ms (it was 2488 ms before the events landed). Commit
`756d61a` fixes it and is pushed; it needs the merge to take effect.

## PHASE 4 — ✅ COMPLETE (commit 04cb246, branch nova/dec03-homepage-rebuild, PR #133)
- **Changed:** homepage speed — server-rendered all 4 sections, capped payload 8/8/8,
  image discipline (explicit width+height, priority on first row only, modern formats),
  deferred non-critical JS.
- **Files touched:** `next.config.ts` · `src/app/globals.css` · `src/app/page.tsx` ·
  `src/components/home/HomePageClient.tsx` · `src/components/home/InternationalEventsSection.tsx` ·
  `src/components/cinema/PosterImage.tsx` · `scripts/audit/lcp.ts` (new, was untracked)
- **Branch:** `nova/dec03-homepage-rebuild` · **PR:** #133 · **Commit:** 04cb246 (pushed)

### LCP — measured with `scripts/audit/lcp.ts`, mobile 390px, 4x CPU throttle
| build | run 1 | run 2 | run 3 | median |
|---|---|---|---|---|
| BEFORE (Phase 4 changes stashed) | 2020 ms | 1980 ms | 2000 ms | **2000 ms** |
| AFTER (Phase 4 changes applied) | 540 ms | 532 ms | 540 ms | **540 ms** |

**3.7x faster. Target under 2500 ms — HIT at 540 ms.**
Production (pre-merge) measured 10 528 ms with the same instrument. Local-vs-production is
NOT a valid comparison (local TTFB ~15 ms vs prod ~730 ms), so both sides of the A/B were
built and served on the SAME port on the SAME machine.

- Checklist: (a) re-measured first — yes · (b) server-rendered — yes, all 4 sections SSR'd ·
  (c) payload capped 8/8/8 with View All — yes · (d) images — explicit width+height, priority
  on first row only, modern formats — yes · (e) non-critical JS deferred — yes.
- Also removed `ssr:false` from `InternationalEventsSection` — it was client-rendered, now
  server-rendered, so the international event links are in the static HTML for crawlers.
- **PROTECTED TRAILER FILES: untouched** (verified via `git diff --stat`).
- **NEXT ACTION:** Phase 5 — site-health script.

## PHASE 5 — ✅ COMPLETE (commit 523eef3, branch nova/dec03-homepage-rebuild, PR #133)
- **Changed:** `scripts/site-health.mjs` (new) — 9 checks, non-zero exit on failure, writes
  `reports/site-health-YYYY-MM-DD.md` with PASS/FAIL per check and every failure's specifics.
- **The daily duty:** attached to the EXISTING daily job — the fleet heartbeat
  (`~/clawd/HEARTBEAT.md`, MORNING SHIFT). **No new cron job was created.** The standing
  duty is also saved in persistent memory, next to the protected-code rule.
- **Files touched:** `scripts/site-health.mjs` (new) · `~/clawd/HEARTBEAT.md` (the duty)
- 4 script bugs found and fixed while testing it:
  1. Check 3 looked for a `<video>` element — the trailers are **YouTube iframes** that are
     only created when the visitor presses play. Now it presses play and asserts the
     youtube-nocookie iframe mounts with a real video id.
  2. Check 2 fetched `&amp;`-escaped URLs verbatim → 503 phantom failures. Now decodes entities.
  3. Check 5 counted `/api/auth/me` 401 as a console error — that endpoint answers 401 for
     anonymous visitors **by design**. Now filtered (and the report names the real URL).
  4. Check 7 flagged any element past the viewport, including ones an ancestor clips with
     overflow:hidden (the hero poster does exactly that). Now only real document-level
     overflow, or an overflow element with NO clipping ancestor, fails.
- 5. `waitUntil: 'networkidle'` HANGS on this site (it keeps a connection open) — the run
     timed out at 900 s. Every wait is now `domcontentloaded` + a fixed settle wait.
- **Production result of the first full run: 7 of 9 PASS.** The 2 failures are real and
  understood: check 4 (production still serves the pre-merge homepage — the check is right,
  the deploy has not happened) and check 2 (3 dead Cineco posters — see FOUND #6, fixed).

## PHASE 6 — ✅ COMPLETE (commits 66944ed + 756d61a, branch nova/dec03-homepage-rebuild, PR #133)
- Source: **https://www.bahrain.com/en/bahrain-calendar** (Bahrain Tourism & Exhibitions Board).
  The original scraper `scrapers/events/sources/bahrain-calendar.ts` was deleted in commit
  435325f; its URL was recovered from git history.
- **robots.txt checked — `https://www.bahrain.com/robots.txt` is only
  `User-agent: *` + a Sitemap line. NOTHING IS DISALLOWED. The phase was unblocked.**
- **The listing API** (found in the page's own JS):
  `https://www.bahrain.com/api/dynamicloading/allevents?categoryId=6&languageID=1&page=N&search=`
  → returns `{items: "<html>", totalPages, currentPage, showingText}`. 3 pages, 19 events.
- **THE KEY FINDING — the ICS endpoint is the source of truth for dates.**
  The listing card shows a date in a `date-range-wrapper`, but that card flattens a
  multi-day event. The detail page offers its own ICS export at
  `https://www.bahrain.com/en/Category/getICSFile?articleId=<hdnArtId>&langId=1&isGoogle=true`,
  which returns a Google Calendar TEMPLATE url whose `dates=` parameter is the real
  start AND end, in UTC, to the second:
  - "National Day Festival" — card says "Dec 17"; ICS says `20261216T210000Z/20261217T205900Z`
    = 2026-12-17 00:00 → 2026-12-17 23:59 Bahrain.
  - "9th Bahrain Jazz Fest" — ICS `20261204T090000Z` = 2026-12-04 12:00 Bahrain, and the
    detail page says "12:00 PM - 10:00 PM". Exact parity.
- **11 of the 19 events are multi-day** (a SECOND `date-range-wrapper` on the card).
  Store start AND end; never flatten.
- **1 of the 19 is a festival HUB page** (`muharraq-nights-2026`) with NO `hdnArtId`
  and NO ICS. It is handled from the listing's own two date blocks (Dec 01 → Dec 30).
- Files touched:
  `src/lib/scrapers/bahrain-calendar.ts` (new — the shared core) ·
  `src/app/api/cron/bahrain-calendar/route.ts` (new — the cron route) ·
  `scripts/sync-bahrain-calendar.ts` (new — the CLI: dry run + gate + publish) ·
  `scripts/verify-bahrain-calendar.ts` (new — reads the rows back) ·
  `supabase/migrations/20261203_add_raw_source_date_text.sql` (new — 4 nullable TEXT columns) ·
  `vercel.json` (the cron entry)
- **Schedule:** `30 7 * * 0,4` UTC = **10:30 BHR Sunday + Thursday**. Verified clear of
  all 9 existing Vercel crons and of the 03:00Z cinema sync (which is 06:00 BHR).
- **Rate limit:** 1 request per 2 seconds, descriptive User-Agent identifying Bahrain
  Nights with a contact URL. Hard 20-minute ceiling (the route's `maxDuration` is 300 s;
  the CLI run measured 93–114 s).
- **Dedupe:** normalised title + date + venue. A match from another source (Platinumlist)
  is ENRICHED, not duplicated, and `source_name` becomes a comma list.
- **Audit trail:** `raw_date_text`, `raw_time_text`, `raw_end_date_text`, `raw_end_time_text`
  — the source's own strings, verbatim, never derived. 4 nullable TEXT columns added
  (additive only; no existing event or movie row dropped, rewritten or altered).
- **RESULT: 19 events published to the live database.** The gate passed 10/10, then a
  read-back re-derived every stored date from the raw audit-trail text on the row itself:
  **19 match, 0 mismatch.** The second run updated all 19 and inserted 0, so the sync is
  idempotent. All 19 are already rendering on the live events page.
- **Files touched:** see above.

## PHASE STATUS
- Phase 1 (freeze trailer code) — ✅ DONE · PR #133 · CI: startup_failure (GitHub-side)
- Phase 2 (homepage layout) — ✅ COMPLETE (commit 7dafb64)
- Phase 3 (poster guarantee) — ✅ COMPLETE (commits be1e19d + 70ba9ad)
- Phase 4 (homepage speed) — ✅ COMPLETE (commit 04cb246) · LCP 2000 ms → 540 ms
- Phase 5 (site-health script + daily duty) — ✅ COMPLETE (commit 523eef3)
- Phase 6 (Bahrain Calendar scraper) — 🔄 IN PROGRESS

## PHASE 1 — ✅ COMPLETE (commit 39a7475, PR #133)
- **Changed:** added `PROTECTED-CODE.md`; appended the same rule + full path list to `CLAUDE.md`;
  appended the same rule + path list to `~/clawd/agent-tasks/AGENT-RULES.md` (shared, binds
  Max/GM/Premiera agent — committed + pushed, 9ea400f); appended the rule to `~/clawd/TOOLS.md`
  (my own standing notes, permanent).
- **Files touched:** `PROTECTED-CODE.md` (new), `CLAUDE.md` (+55), `PROGRESS-DEC03.md` (new),
  `agent-tasks/AGENT-RULES.md` (separate repo).
- **Branch:** `nova/dec03-homepage-rebuild` · **PR:** #133 · **Commit:** 39a7475
- **Status:** pushed, PR open. **CI: `content-gate` + `hero-picture-gate` both died
  `startup_failure` at 0s (run 05:36Z).** Not retried, workflow file not rewritten —
  per Section 0 rule 6. Vercel was still pending at the time of writing.
- **Tier 1 fully frozen (10):** `TrailerPlayer.tsx` · `TrailerModal.tsx` · `lib/cinema/trailer.ts` ·
  `lib/cinema/use-prefers-reduced-motion.ts` · `lib/cinema/featured-trailers.ts` ·
  `cinema/NetflixHero.tsx` · `regional/RegionalTrailerHero.tsx` ·
  `international/InternationalTrailerHeader.tsx` · `app/cinema/layout.tsx` ·
  `app/regional/layout.tsx`
- **Tier 2 protected regions (10):** `app/cinema/page.tsx` · `app/regional/page.tsx` ·
  `app/international/page.tsx` · `cinema/CinemaPageClient.tsx` ·
  `app/regional/RegionalPageClient.tsx` · `app/international/InternationalPageClient.tsx` ·
  `cinema/MovieCard.tsx` · `cinema/MovieModal.tsx` · `cinema/FeaturedMovie.tsx` ·
  `home/HomePageClient.tsx`
- **Tier 2 exception recorded:** the shared `<PosterImage>` IS permitted in
  `MovieModal.tsx` / `MovieCard.tsx` — their trailer blocks may not change. This resolves the
  direct conflict between Phase 1 (freeze) and Phase 3 Layer 2 (poster fallback).
- **Do-not-reinstate recorded** in all three places: "Explore by Category" + "Trending This Week"
  removed by Shareef's decision 3 Dec 2026.
- **Phase 1(e) smoke test:** deferred into Phase 5 — it belongs to `scripts/site-health.mjs`,
  which does not exist yet. Tracked there, not here.


## CI NOTE (from Section 0 rule 6)
GitHub Actions is throwing `startup_failure` at 0s on content-gate / hero-picture-gate
(6 occurrences on 2026-12-03). Rule for this run: push branch, open PR, try CI ONCE.
If it dies with startup_failure at 0s → note it, do not rerun, do not rewrite the workflow.
At end of run: ask Shareef ONCE about admin-merge. No self-authorised bypass.

## BUILD/MEASUREMENT TRAPS (cost time on 2026-12-03 — do not repeat)
1. **The homepage is ISR-cached** (`prerender-manifest.json` → `/` has
   `initialRevalidateSeconds: 120`). After a code change, the **prerendered HTML in
   `.next/server/app/index.html` keeps the PREVIOUS build's CSS chunk hash**, while
   `.next/static/css/` holds the NEW hashes. The page then 404s its own stylesheet and
   every JS chunk, and the browser reports MIME-type errors. **Fix: `rm -rf .next/cache`
   before measuring**, then rebuild and start the server fresh.
2. **A stale `next-server` can hold the port.** `lsof -ti:<port> | xargs kill -9`
   (a plain `pkill -f "next start -p <port>"` does NOT match — the process renames itself
   to `next-server`). There was a `next-server` from **17 Oct 2026** squatting on 3199.
3. **Never measure against a server that is running while you build.** Restart it AFTER
   the build finishes, or the chunk manifest will not match what is served.
4. **The LCP instrument must exist for the measurement to run.** `scripts/audit/lcp.ts`
   is UNTRACKED — a `git stash -u` removes it and `npx tsx scripts/audit/lcp.ts` dies with
   ERR_MODULE_NOT_FOUND. Keep a copy outside the tree when stashing.
5. **Local A/B, not local-vs-production.** Local TTFB is ~15 ms vs ~730 ms on production,
   so a local 528 ms vs a production 10 528 ms comparison is meaningless. To compare,
   build the tree twice (with and without the change), serve both on the same port, and
   take 3 runs of each.

## FOUND — NOT FIXED
1. **`/attractions?category=<x>` is a no-op filter.** `AttractionsPageClient` initialises
   `selectedCategory` from `useState(null)` and never reads the `?category=` query param;
   the chips set it on click only. Verified live: `/attractions`, `/attractions?category=family`
   and `/attractions?category=tour` all return the same 37 results. Six header dropdown
   links (`tour`, `water-sports`, `indoor`, `sightseeing`, `boat-tour`, `desert-safari`) and
   the removed "Family" tile were therefore aliases of `/attractions`.
   **Fix (not applied — out of Phase 2 scope):** in `AttractionsPageClient.tsx`, seed
   `selectedCategory` from `useSearchParams().get('category')` and validate it against the
   `categories` array before applying. One line, restores 7 nav links.
2. **The homepage header nav is invisible to crawlers.** The desktop dropdowns render only
   on `activeDropdown === item.name` (hover) and the mobile menu only when
   `mobileMenuOpen` is true, so the server-rendered HTML contains **zero** header links —
   only buttons. The static HTML's internal links are the hero quick-filters + the footer.
   This is why the footer replacements in Phase 2 matter.
3. **`/family-kids` renders "No attractions found"** (HTTP 200, zero rows in
   `attractions` for the family set). The page and its metadata exist; the data does not.
   Content gap, not a link gap.
4. **Pre-existing `tsc` errors in `tests/e2e/*`** — Playwright `request.post({ body })`
   typing (14 errors). Unrelated to this work; they predate the branch.
5. **`PROTECTED-CODE.md` claimed `scripts/site-health.mjs` already existed.** It did not —
   the Phase 1 text was a forward reference to Phase 5. Corrected when Phase 5 lands.
6. **The Phase 3 poster ingest guard had a hole, and the site-health check found it.**
   `scripts/sync-cinema.ts` → `backfillPoster()` wrote `poster_url` with **no validation
   at all**; the guard only existed on the main sync path. It also only ever checked rows
   the sync was writing FRESH, so a poster that was live when it was stored and died later
   stayed dead forever. Three rows were exactly this — "Jaheem Al3abereen", "Lelah Bazet
   Khales" and "Om CH.1 Udhiram:the Blood Wood" (Cineco, created 19–30 Nov, before the
   guard existed). Their posters now 404 on the cinema page.
   **Fixed:** the guard now runs in `backfillPoster()` too, with the same three-way
   behaviour (ok → write, network-error → keep the stored poster, rejected → write null);
   and the three dead URLs were nulled, so they render as the branded placeholder.
   `src/app/api/cron/sync-cinema/route.ts` (the TMDB route) also writes `poster_url`
   unvalidated — it only ever writes TMDB's own CDN, so it is lower risk, but it is the
   same shape of hole.
7. **CI: `content-gate` and `hero-picture-gate` still die with `startup_failure` at 0s.**
   Confirmed again on this push (runs 47099448610 / 47099446323). `Vercel` and
   `Vercel Preview Comments` PASS. Per Section 0 rule 6 the workflows were not rewritten
   and the gates were not rerun in a loop. **Shareef's call: admin-merge past branch
   protection, or fix the GitHub-side runner.**
8. **The homepage "International / GCC Events" section renders only when there are
   international events.** `InternationalEventsSection` returns `null` when
   `events.length === 0`, so the section disappears from the DOM entirely rather than
   showing an empty state. Expected behaviour, but worth knowing: the homepage's fourth
   section is conditional on data, not a fixed part of the layout.
9. **The homepage check-4 failure on production is expected until PR #133 merges.**
   Production still serves the pre-Phase-2 homepage, so "Explore by Category" is still
   there and "Upcoming Local Events" is not yet. The check is correct; the site is just
   not deployed yet.

---

## PHASE 2 — ✅ COMPLETE (commit 7dafb64, PR #133)
- **Changed:** homepage reduced to the four target sections; every removed section's data
  fetch deleted (not hidden); "Upcoming Events" → "Upcoming Local Events"; footer links
  added for the category paths the tiles used to carry.
- **Files touched:**
  `src/components/home/HomePageClient.tsx` · `src/app/page.tsx` ·
  `src/lib/i18n/translations/en.ts` · `PROTECTED-CODE.md` (do-not-reinstate extended)
  **Deleted:** `components/home/CategoryShowcase.tsx` · `TrendingSection.tsx` ·
  `HappeningNow.tsx` · `TonightQuickView.tsx` · `FavoritesBar.tsx`
- **Branch:** `nova/dec03-homepage-rebuild` · **PR:** #133 · **Commit:** 7dafb64
- **Status:** pushed (force-with-lease — the remote branch still pointed at the pre-rebase
  `39a7475`). **CI:** Vercel PENDING, Vercel Preview Comments SUCCESS;
  `content-gate` + `hero-picture-gate` did not start (GitHub-side `startup_failure`,
  same as Phase 1). Not retried, workflow not rewritten — per Section 0 rule 6.

### What was removed (reported in full)

| # | Section | Where it sat | Fetch deleted |
|---|---|---|---|
| 1 | "Explore by Category" (6-tile grid + "Explore Everything") | between Upcoming Local Events and International | `getStats()` (8 `COUNT(*)` queries) |
| 2 | "Trending This Week" (Top 5 Venues / Top 3 Events) | same gap | `getTrendingData()` (2 queries) |
| 3 | "Your Favorites" localStorage bar | same gap | none |
| 4 | Premium Ad Slider | between hero and Cinema | `showAds` timer + `AdBanner` mount |
| 5 | "Happening Now" countdown strip | between hero and Cinema | `getHappeningNowEvents()` |
| 6 | "Tonight Quick View" | between hero and Cinema | shared payload of the above |
| 7 | "Regional Disruption Notice" | below hero | it was already an empty comment |

**Kept deliberately:** the hero (video masthead + the page's only `<h1>`) and the
"Tonight in Bahrain" / "This Weekend" sub-links (brief: leave as they are).

### Consequences
- **Monetisation:** the homepage no longer serves ads. `GET /api/public/ads?targetPage=homepage
  &placement=slider` returned `{"ads":[]}` on 3 Dec 2026 — zero live ads, so no revenue lost
  today, but a future homepage ad needs a section to live in. `/offers` + `/places` unaffected.
- **SEO:** the six tiles were the only *server-rendered* links to `/events?category=sports`
  and `/attractions?category=family` (the header dropdowns are hover-only — see FOUND #2).
  Footer replacements added: Events column now carries **Sports** (`/events?category=sports`)
  and **Family & Kids** (`/events?category=family`); Explore column carries **Family & Kids**
  (`/family-kids`) for the attractions intent. `?category=` on `/events` **is** honoured
  (`EventsPageClient` reads `useSearchParams`); on `/attractions` it is not (FOUND #1).
- **Rename:** heading + `en.ts` `home.sections.upcomingEvents` → "Upcoming Local Events".
  The international-events key (`en.ts:82`) was left alone. The homepage contains **no**
  analytics calls and no `aria-label` carrying the old text, so there was no analytics
  event name to rename.
- **Verification:** `tsc --noEmit` → 0 errors in `src/` (the `tests/e2e` errors are
  pre-existing). `npm run build` → ✓ compiled, 250 static pages. The built homepage HTML
  now contains exactly: `h1` (hero) → `h2 🎬 New Movies & Trailers` → `h2 🔥 Upcoming Local
  Events`, and zero occurrences of "Explore by Category" / "Trending This Week" /
  "Happening Now" / "Tonight Quick View" / "Your Favorites".


---

## PHASE 3 — ✅ COMPLETE (commits be1e19d + 70ba9ad, PR #133)
- **Changed:** three layers — data backfill, render-time `<PosterImage>` fallback, ingest guard.
- **Files touched:**
  `scripts/audit/poster-audit.ts` (new) · `scripts/audit/repair-broken-posters.ts` (new) ·
  `scripts/audit/poster-render-test.ts` (new) · `scripts/sync-cinema.ts` ·
  `src/components/cinema/PosterImage.tsx` (new) · `src/components/cinema/MovieCard.tsx` ·
  `src/components/cinema/MovieModal.tsx` · `src/components/home/HomePageClient.tsx`
- **Branch:** `nova/dec03-homepage-rebuild` · **PR:** #133 · **Commits:** be1e19d, 70ba9ad
- **Status:** pushed. **CI:** Vercel runs; `content-gate` + `hero-picture-gate` did not start
  (GitHub-side `startup_failure`, 0s). Not retried, workflow not rewritten — per Section 0 rule 6.

### Layer 1 — poster audit (before → after)

| measure | before | after |
|---|---|---|
| movie rows | 953 | 953 |
| now-showing rows | 47 | 47 |
| poster URLs HEAD-checked | 887 | 888 |
| HTTP 200 OK | 871 | 873 |
| strictly broken (non-200) | 82 | 80 |
| **brief-definition broken** (null/empty + dead URL) | **49** | **47** |
| broken rows among now-showing | 0 | 0 |
| dead URLs remaining in DB | 82 | **0** |

- **Refetched from the cinema source (2 rows repaired):** `Aakasamlo Oka Tara (Telugu)`,
  `Ramayana: Rise Legend(tamil)`.
- **Nulled 15 remaining dead poster URLs** (a dead URL is worse than `null` — `PosterImage`
  handles `null` gracefully): `Biker (2026)` · `Goat (english)(3d)` ·
  `Mualif Wa Mokhrij Wa Harame` · `Pookie` · `Prakam Banam` · `Prathi Chaya` ·
  `Saffah El Tagammo3` · `Scene(tamil)` · `Shabab Al Bomb 3` · `Talaani` ·
  `The Spongebob Movie:(2025)` · `The Super Mario Galaxy(3d)` ·
  `Three Wishes For Cindrella` · `Tn 2026: Thanga N Atchathiram` ·
  `Vidyarthi Vidyarthinikale`.
- **33 `placeholder-url` rows kept**: their URL returns `200 image/webp` (a live VOX
  placeholder) and is excluded by the existing usability filters.
- **Artefacts:** `/tmp/poster-audit-before.json` · `/tmp/poster-audit-after.json` ·
  `/tmp/poster-audit-before.log` · `/tmp/poster-audit-after.log` ·
  `/tmp/poster-repair.log` · `/tmp/poster-repair2.log`

### Layer 2 — render-time fallback
- `src/components/cinema/PosterImage.tsx` (new shared component). Null/empty `src` **or**
  `onError` → a branded dark placeholder with the movie title and a small Bahrain Nights
  mark, absolutely positioned in the same box (same aspect ratio, no layout shift, never a
  broken-image icon, never an empty grey box).
- Wired into `MovieCard.tsx` · `MovieModal.tsx` · `home/HomePageClient.tsx`.
  (`MovieCard.tsx` / `MovieModal.tsx` are Tier 2 protected — the shared `<PosterImage>` is the
  explicit Tier 2 exception in `PROTECTED-CODE.md`. Their trailer blocks were not touched.)

### Layer 3 — ingest guard
- `scripts/sync-cinema.ts`: `validatePosterUrl()` checks HTTP 200 **and** an `image/*`
  content-type before a poster URL is written. Definite failure → retry once → write
  `null` and log the title. Network/timeout failure → leave the stored poster untouched
  (a flaky network must not blank a good poster). Applied to the TMDB-derived and the
  cinema-derived poster write paths.

### Verification
- `npx tsc --noEmit` → 0 errors in `src/` + `scripts/` (the `tests/e2e` errors predate this branch).
- `npm run build` → ✓ Compiled successfully in 35.4s.
- Runtime (fresh `next start -p 3199` from the latest build, not a stale process):
  `scripts/audit/poster-render-test.ts` → `fallback: 4 placeholder(s), 0 broken image(s)`,
  `PASS — poster rendering (real pages + failed-poster fallback)`.
- The sizing fix (70ba9ad) was verified against a **freshly restarted** server: an earlier
  attempt used a stale process whose chunk manifest no longer matched the build, which
  produced a false chunk-404 — the instrument was stale, not the site.

---

# APPENDIX — 3 DEC 2026, POST-MERGE CORRECTIONS (Parts 0, B, C, D)

**OWNER: Premiera agent.** This appendix supersedes the "COMPLETE" marker above: the Dec 3
job shipped three bad-data bugs to production, and this appendix records the correction.

**Status at time of writing:** Parts B, C and D are implemented in code. The 19 Bahrain
Calendar rows are STILL HIDDEN and the cron is STILL PAUSED. Unhiding is the last step and
requires the verification sweep to pass first.

## Part 0 — PAUSE + HIDE (done, before anything else)
- **Cron PAUSED, NOT DELETED.** `vercel.json` no longer carries `30 7 * * 0,4`; the deployed
  cron list is 9 entries with `/api/cron/bahrain-calendar` absent. Two-layer kill switch:
  the route and the CLI both require `BAHRAIN_CALENDAR_ENABLED=1`.
  PR #134 closed (stale base) → rebased → **PR #135 merged** (`c58b4ee`).
- **19 rows hidden, not deleted.** `is_hidden = true`; audit columns (`raw_date_text`,
  `raw_time_text`, `raw_end_date_text`, `raw_end_time_text`, `source_url`) intact.
  Verified 19/19 hidden after every subsequent change.

## Part A — CI DIAGNOSIS (done, earlier in the session)
- The `startup_failure` was NOT a GitHub incident and NOT our YAML.
- Root cause: **GitHub's default `pull_request_target` policy on PUBLIC repositories** —
  the gate workflows are triggered by `pull_request_target` and were refused before any job
  was created (hence 0s and no job logs). The private `eventsbahrain` repo was exempt,
  which is why "two repos at once" looked like one shared dependency.
- Fix: a **scoped GitHub Actions policy** (`21268`) allowing `pull_request_target` for
  `.github/workflows/content-gate.yml` and `.github/workflows/hero-picture-gate.yml` ONLY.
  The same policy was applied to `premieralive`.
- Verified with a real PR: both gates start, fetch files, build the diff and PASS.
  Diagnostic probe workflows were then removed via PR #146.

## Part B — NEVER INVENT A TIME
- **Root cause of the bug:** the ICS instant carries a time-of-day, but for an event whose
  source page displays no time it is **MIDNIGHT — a placeholder**. The first run turned that
  placeholder into a real `00:00` start and a `00:00`–`23:59` span. The site rendered
  "Thursday, December 3, 2026 · 12:00 AM" for a day-long festival.
- **The fix:** the time comes from ONE place only — the time the source LITERALLY DISPLAYS,
  in the detail page's `status-time-wrapper`. If the source displays no time, the stored time
  is **NULL**. A NULL is correct data; a midnight default is invented data.
  - `src/lib/scrapers/bahrain-calendar.ts`: `fetchDetailPage()` (one fetch for article id +
    literal time + og:image), `parseTimeRange()`, and the scraper now sets
    `raw_time_text` = the source's own string, verbatim.
  - The ICS is still authoritative for the **DATES** (start/end day); it is never used for
    the time.
- **Retroactive repair** (`scripts/repair-bahrain-calendar-times.ts`): all 19 rows re-read
  against their source page.
  - **13 rows had a REAL source time** — kept (extracted, not defaulted).
  - **6 rows were FABRICATED** — nulled (`start_time`, `end_time`, `time` all NULL).
  - **0 rows still store `00:00`.**
- **Render side (no invented time anywhere):**
  - `src/app/events/[slug]/page.tsx` — the JSON-LD used to emit
    `startDate: ${date}T${time || '19:00'}:00` and a flat `23:59` end for EVERY event.
    Now a date-only event emits the date alone and omits `endDate`.
  - `src/app/events/[slug]/EventDetailClient.tsx` + `src/components/events/AddToCalendar.tsx`
    — `endDate` is now optional; the add-to-calendar links carry a date-only event as a
    date, not as a fabricated 23:59.
  - Event cards, the modal and the "Happening Now" surfaces already guard on the time
    being present, so a NULL time removes the chip, the clock icon and the When-row line.
- **The gate was upgraded** — the old one passed 10/10 WHILE SHIPPING THE FABRICATION,
  because it only asked "does the stored value match the source?" and the stored value was
  wrong in BOTH columns at once. The gate now asserts:
  - (a) `raw_time_text` empty → parsed time is null;
  - (b) no `00:00` start unless `raw_time_text` literally shows midnight;
  - (c) no `00:00`–`23:59` span unless the source says all-day;
  - (d) the table keeps source-vs-DB-vs-rendered and gains a **"source had a time? yes/no"**
    column.
  - The stored time must re-derive from the raw source string.

## Part C — POSTERS
- **C1 (source image):** `tourismbh.com` is NOT blocking hotlinks — the flyer loads through
  our own optimiser on production (`200`, `image/jpeg`). The `next.config.ts`
  `remotePatterns` fix (`756d61a`) therefore survives; no re-hosting was needed.
- **C1 (ingest guard):** new `validateImageUrl()` — HEAD for `200` + an `image/*`
  content-type, one retry, then null. Fallback order: **source flyer → og:image from the
  event's own detail page → null**. The winner is recorded in the new
  `events.image_source` column (`'flyer' | 'og:image' | NULL`).
  Migration: `scripts/add-events-image-source-column.sql` — a **nullable** column with no
  default; no existing row is dropped, rewritten or re-indexed. Applied via the Supabase
  Management API and verified.
- **C2 (one shared image component):** `src/components/common/SafeImage.tsx` is now the
  ONE image component for the whole site — null/empty `src` **or** `onError` → a branded
  placeholder (dark card, title in readable type, small Bahrain Nights mark, same aspect
  ratio, no layout shift). Never raw alt text, never a blank rectangle, never a
  broken-image icon.
  - `src/components/cinema/PosterImage.tsx` is now a thin wrapper over it, keeping its
    historic `poster-placeholder` test id. Movie behaviour is unchanged.
  - **18 `<Image>` call sites** across the event-facing surfaces were routed through
    `<SafeImage>`: `EventsPageClient` (grid + list) · `EventCard` (grid + list) ·
    `EventModal` · `EventHero` · `EventGallery` · `events/InternationalEventsSection` ·
    `VenueCard` · `home/HomePageClient` (Happening Now) · `home/InternationalEventsSection` ·
    `home/SurpriseMe` · `events/category/[category]/CategoryPageClient` ·
    `events/[slug]/EventDetailClient`.
  - The protected trailer files were NOT touched.
- **C3 (the card that rendered nothing):** the events grid card rendered NO image element
  at all when `src` was empty — it now goes through `<SafeImage>`, which always renders
  either the image or the placeholder.

## Part D — DEDUPLICATION
- **Root cause:** the match key included the TIME. The fabricated `00:00` meant a Bahrain
  Calendar row never matched its Platinumlist twin. Part B removed the fabrication, but the
  key was still wrong — a time is not part of an event's identity.
- **The new key:** **DATE ONLY** + fuzzy title + venue (`src/lib/scrapers/dedupe.ts`).
  Titles are normalised (lowercase, punctuation/quotes/smart quotes stripped, ordinals
  stripped, trailing venue/city clauses removed) and compared with a composite score:
  containment + a head-token rule, because one source names the SHOW and the other names
  the VENUE.
- **The Jazz Fest question, answered by reading both source pages:**
  `bahrain.com/en/bahrain-jazz-fest-2026` carries the meta title **"9th Bahrain Jazz Fest"**
  but its own body text says **"Mark your calendars for the 10th edition of the BNP Paribas
  Bahrain Jazz Fest, returning to the Royal Golf Club in Riffa."** The event is the **10th
  edition**; the meta title is stale. Same date, same time, same venue as the Platinumlist
  row → **the same event**, merged. Stripping ordinals is what makes them match.
- **4 merges applied** (`scripts/dedupe-bahrain-calendar.ts --apply`), verified by read-back:
  | duplicate (hidden, kept) | survivor (visible, enriched) |
  |---|---|
  | Trevor Noah Live Comedy Show | Trevor Noah at Terminal 4 by Beyon, Exhibition World Bahrain |
  | 'Feena Nehke?' Comedy Show | "FEENA NEHKE?" - Comedy Show by John Achkar live in Bahrain |
  | André Rieu and His Johann Strauss Orchestra | André Rieu at Beyon Al Dana Amphitheatre, Bahrain |
  | 9th Bahrain Jazz Fest | 10th BNP Paribas Bahrain Jazz Fest |
  - The **richer row survives** (real poster + real time — the Platinumlist row), enriched
    with the Bahrain Calendar audit trail, and both sources are recorded on it
    (`source_name = 'platinumlist+bahrain_calendar'`).
  - The duplicate is **hidden, never deleted** — the audit trail stays.
  - **0 pairs flagged** for Shareef; **0 internal duplicates** among the 19.

## THE STANDING RULE THIS JOB TAUGHT (added to the agent rules and the skill)
> A scraper's gate must assert BOTH that what we have matches the source AND that we have
> not manufactured anything the source did not contain. Measuring source-vs-stored is not
> enough: the stored value can be wrong in BOTH columns at once. That is exactly how a
> midnight PLACEHOLDER in a feed became a published "12:00 AM – 11:59 PM" on the live site,
> with a gate that reported 10/10 PASS.

## site-health.mjs — 3 NEW CHECKS + 2 FALSE-POSITIVE FIXES
- **10. no invented times** — no published event may store or render a time that its
  `raw_time_text` does not support.
- **11. no duplicate published events** — no two published events may share a date +
  fuzzy-matched title + venue.
- **12. no blank images, no raw alt text** — no `<img>` may be broken or src-less, and no
  alt string may appear as visible page text.
- **Fix — the homepage section check was reading the DOM before the page was scrolled.**
  The lower homepage sections sit inside `<Deferred>`, which mounts them with an
  IntersectionObserver, so they are not in the DOM until scrolled into view. The check
  reported "International / GCC Events" missing — a fault in the CHECK, not on the site
  (the SSR payload carries the events; the section renders correctly). The check now
  scrolls the page before reading the headings.
- **Fix — "Permissions policy violation: compute-pressure is not allowed in this document"**
  is emitted by the browser for the cross-origin YouTube iframe in the frozen trailer
  player. It is a browser notice about a frame we do not control, so it is now filtered out
  of the console-error check (like the anonymous `/api/auth/me` 401 was).

## PRODUCTION HEALTH AFTER THE MERGE (measured, not assumed)
`node scripts/site-health.mjs https://www.bahrainnights.com` — **9 PASS, 2 FAIL**, both
failures then shown to be faults in the CHECK, not on the site:
- console errors **23 → 1** (the `tourismbh.com` 400s are fixed by `756d61a`; the 1
  remaining is the YouTube permissions-policy notice, now filtered).
- "Upcoming Local Events" **present** (it was missing before the merge).
- "International / GCC Events" — a check artefact (see above), now fixed.
- LCP 1952 ms (target ≤ 2500 ms). · 970 sitemap routes, 0 non-200. · 0 broken images.

## NEXT ACTION (single, for the next session)
Run the verification sweep against production (checks 10, 11, 12 + the visual card check),
confirm the 4 merged survivors and the 15 remaining rows render correctly, then **unhide**
the Bahrain Calendar rows and re-enable the cron — only if every check passes.

---

# APPENDIX 2 — 3 DEC 2026, THE CORRECTION LANDED

Parts B, C and D are implemented, merged and **verified against production**.
The Bahrain Calendar events are visible again and the cron is running.

## What landed, in order
| PR | What | Merge |
|---|---|---|
| #147 | Part B (times) + Part C (posters) + Part D (dedupe) | `7be49ec` |
| #148 | Expose the source audit trail so the health check can SEE it | `cd45590` |
| #149 | Re-enable the cron + fix the check-12 false positive | `a73f33b` |

Both gates (`content-gate`, `hero-picture-gate`) passed on all three PRs. The
scoped GitHub Actions policy (`21268`) held.

## A FINDING WORTH KEEPING — a check that cannot see the data is not a check
The invented-times check reported **PASS** on the first production run while
seeing nothing at all. The public events API returned a mapped shape carrying
only the legacy `time` column — no `start_time`, no `end_time`, no
`raw_time_text`, no `source_name` — so the check read empty fields and had
nothing to complain about.

**A check that passes because it cannot see the data is worse than no check,
because it looks like a verdict.** PR #148 exposes the audit trail in the
listing select and the mapper.

The raw-time rule is also **SOURCE-SPECIFIC**: only the Bahrain Calendar
scraper writes `raw_time_text`. The other sources predate the audit trail.
Scoping the rule stops it flagging every Platinumlist event for a column that
source never promised to write.

## THE HEADLINE — the bug as reported, before and after
**Before** (live, 3 Dec): "Heritage Village Festival" showed
"Thursday, December 3, 2026 · 12:00 AM" with a When row reading
"12:00 AM – 11:59 PM".

**After** (live API, 3 Dec):
```
2026-12-03  time=16:00:00  raw=04:00 PM  | Heritage Village Festival
2026-12-01  time=None      raw=None      | Celebrate Bahrain Shopping Festival
2026-12-08  time=None      raw=None      | IRONMAN 70.3 Bahrain 2026
2026-12-11  time=None      raw=None      | Raffah Media Festival
2026-12-17  time=None      raw=None      | National Day Festival
2026-12-31  time=None      raw=None      | Celebrate Bahrain Closing Festivities
```
A real source time where the source gives one, and NO time where it does not.

## FINAL COUNTS
| | before | after |
|---|---|---|
| Bahrain Calendar rows published | 19 (bad) | **15** (4 duplicates merged away) |
| Rows with a fabricated time | 6 | **0** |
| Rows with a real source time | 13 (3 were placeholders, 10 real) | **9 visible** (+4 merged into survivors) |
| Duplicate pairs on /events | 4 confirmed | **0** |
| Poster: every card renders | no (empty rectangles / raw alt text) | **yes** (image or branded placeholder) |
| site-health checks passing | 9 of 11 (2 were check artefacts) | **12 of 12** |

## THE DEDUPE MERGES (4) — the richer row survived, the duplicate was hidden
| hidden duplicate (audit trail intact) | visible survivor (both sources recorded) |
|---|---|
| Trevor Noah Live Comedy Show | Trevor Noah at Terminal 4 by Beyon, Exhibition World Bahrain |
| 'Feena Nehke?' Comedy Show | "FEENA NEHKE?" - Comedy Show by John Achkar live in Bahrain |
| André Rieu and His Johann Strauss Orchestra | André Rieu at Beyon Al Dana Amphitheatre, Bahrain |
| 9th Bahrain Jazz Fest | 10th BNP Paribas Bahrain Jazz Fest |

**The Jazz Fest question, answered:** the bahrain.com page carries the meta
title "9th Bahrain Jazz Fest" but its own body says "Mark your calendars for
the 10th edition of the BNP Paribas Bahrain Jazz Fest, returning to the Royal
Golf Club in Riffa." The meta title is stale; the event is the **10th edition**.
Same date, same time, same venue — one event.

## THE CRON IS BACK
`vercel crons ls` → **10 cron jobs**, including
`/api/cron/bahrain-calendar` at `30 7 * * 0,4` (Sunday + Thursday, 10:30
Bahrain). `BAHRAIN_CALENDAR_ENABLED=1` is set in the Vercel production
environment. The route still requires its cron secret (a GET returns 401).

The update path never writes `is_hidden`, so a re-sync cannot change any row's
visibility. Visibility changes only ever happen through an explicit operation.

## A SECRET FOUND AND FIXED EN ROUTE
`src/components/events/VenueCard.tsx` had a **Mapbox token hardcoded in the
source**. GitHub's push protection blocked the push — correctly. The token now
comes from `NEXT_PUBLIC_MAPBOX_TOKEN`, which is set in the Vercel production
environment. A secret in the repo is a secret in every clone.

## NEXT ACTION
None. This job is complete. The daily site-health check continues to run from
the fleet heartbeat (`~/clawd/HEARTBEAT.md`, MORNING SHIFT) and will now catch
a fabricated time, a duplicate, or a blank card on its own.

---

# APPENDIX 3 — 3 DEC 2026, COUNTS, LABELS, AND TWO UNBLOCKED PRs

## The counters — one shared module, one definition, one number

**The bug:** the homepage hero said "26 local events" while `/events` said "45
events found". Both were true of a DIFFERENT filter.

| surface | rule (before) | count |
|---|---|---|
| homepage hero | published, not hidden, Bahrain, **starts today or later** | 26 |
| /events | published, not hidden, Bahrain, **end_at > now** | 45 |
| regional page | the hero's rule + its own GCC+UK rule | 26 / 459 |
| /international | published, active, non-Bahrain, end_at > now + 6-month window (in JS) | 443 |
| category page | published, not hidden, Bahrain, end_at > now (inline) | — |
| this-weekend | published, not hidden, **NO country filter**, weekend window | — |
| regional list | published, active, starts today or later, end_at > now | — |

**SEVEN inline definitions.** The 19-event gap was every multi-day event
still running — including seven Bahrain Calendar rows — which is exactly what
a visitor looking for tonight is looking for.

**Shareef's decision, applied:** a local event is **published, not hidden, in
Bahrain, and has not already ended**.

### AFTER — every counter on the site
| surface | before | after |
|---|---|---|
| homepage hero — local | 26 | **45** |
| homepage hero — international | 445 "Events in GCC and UK" | **443 "International Events"** |
| /events — "N events found" | 45 | **45** |
| /international — "All Countries (N)" | 443 | **443** |
| /regional — Local Events | 26 | **45** |
| /regional — GCC + UK Events | 459 | **443 "International Events"** |

`src/lib/events/counts.ts` is the single source:
- `applyLocalEventFilter()` — used by the counter AND by every local listing
  (/events, the category page, the this-weekend page).
- `getInternationalEventsWithCount()` — the list AND its count from ONE call,
  so they are the same array.
- `getLiveEventCounts()` — returns `{local, international, internationalEvents}`
  so the homepage renders the international section AND shows its count from
  the same array.

### THE SIX-MONTH WINDOW — and why it is not in SQL
An earlier attempt re-expressed the window in SQL and produced **640 against a
parent set of 535** — a subset larger than its superset, which is impossible,
and was the proof the SQL was wrong. The window now lives in exactly ONE
place: the JavaScript `applyPostFilter` inside `getInternationalEvents()`.
A second implementation of a window is a second thing that can drift, and a
count that disagrees with the page it describes is worse than no count.

### THE LABELS
"445 Events in GCC and UK" was false — the number counted every non-Bahrain
event: Germany, Jordan, Lebanon, Oman, Qatar, Saudi Arabia, Türkiye, UAE, UK,
USA. Both that label and the regional page's "GCC + UK Events" are now
**"International Events"**, and both show the same number as /international.

### ALSO FIXED
- The **this-weekend** page was titled *"Events in Bahrain This Weekend"* and
  declared `numberOfItems` in its JSON-LD, but its query had **no country
  filter** — it listed Dubai and London events and counted them in a Bahrain
  page.
- The homepage carried its own **fourth** inline `getInternationalEvents()`.

## site-health check 13 — the counters agree
Reads the numbers out of the **rendered pages**, not the database:
- the hero's local count equals the count `/events` returns;
- the hero's international count equals the count `/international` returns;
- the homepage and `/regional` show the SAME international number;
- no count exceeds the number of rows it is drawn from.

**Production, 3 Dec 2026: `hero 45/443 · /events 45 · /international 443 ·
/regional 443` — ALL 13 CHECKS PASS.**

## /regional — the image was a COMPONENT GAP, not one broken image
The broken `cdn.platinumlist.net` poster resolved fine at the origin
(`200`, `image/png`) — it was a transient optimizer fetch failure. But the
`/regional` surfaces had **never gone through `<SafeImage>`**: seven `<Image>`
sites across six files (the regional listing, the location page, the country
page, the event modal, the blog card, the blog modal). A failed fetch there
rendered a broken image.

All seven now render through `<SafeImage>`, so a failed fetch renders the
branded placeholder. The Tier 1 frozen `RegionalTrailerHero.tsx` is the ONE
regional file that still uses a raw `<Image>`, and it must stay that way.

**Lesson: when you sweep image components, sweep EVERY surface family.** The
first sweep covered `components/events/`, `components/home/` and `app/events/`
and missed `app/regional/` and `components/regional/` entirely.

## The two PRs, re-triggered
Both had died at `startup_failure` before the policy fix and had never re-run.

| PR | content-gate | hero-picture-gate |
|---|---|---|
| #131 `feature/ai-dj-engine` (68 files) | **success** (run 187) | **success** (run 70) |
| #137 `fix/pr101-cinema-run-history` | **failure** (run 193) | **success** (run 76) |

`gh run rerun` refused #137's runs — *"This workflow run cannot be retried"* —
because the workflow file had been deleted from main by PR #146. The
`gh pr close` + `gh pr reopen` fallback fired the gate with zero commits and
zero diff, because the gate triggers on `types: [opened, synchronize,
reopened]`.

**#137's content-gate failure is a REAL verdict, not a startup failure:**
```
FAIL: Google Indexing API reference found (permanently banned).
  71:+echo "  the added lines mentioning indexing[.]googleapis[.]com : $COUNT"
RESULT: FAILED. This PR must not be merged.
```
That is the repo's own content rule firing on the PR's added line 71. Not
merged, not reviewed, no line changed — Shareef's instruction was to make CI
run and report, and that is what happened.

## premieralive — the policy was never exercised
Its content-gate had failed `startup_failure` 4× on 3 Dec after succeeding
every day Nov 25 – Dec 2. The scoped policy (21282) had been created at
18:04 — *after* the last failure — and had never been run. A benign probe PR
(one markdown file) proved it:
```
content-gate  pull_request_target  completed  success
  ✓ Check out main (trusted copy of the check script)
  ✓ Fetch the PR file list and diff
  ✓ Run content rules
```
**First success since 2 Dec.** Probe closed, branch deleted.

## THE STANDING RULE ADDED
> A CI failure is not attributed to the provider until the provider's status
> page is checked AND the attribution is tested. The test is cheap: one
> benign probe PR. Run the probe before writing off a blocker as someone
> else's.

Three days were lost to "GitHub-side infra" when the cause was a scoped
policy that existed but had never been exercised.

## AN OPERATIONAL TRAP, RECORDED
`gh pr merge --delete-branch` deletes the LOCAL branch and checks out the
LOCAL `main` — which in this worktree was stale. Twice it left the worktree
on an old tree, so a merged fix appeared to be missing and a health check ran
a stale script. The fix is `git checkout -B main origin/main` after a merge,
and to verify with `git log --oneline -1` before trusting a local file.

---
---

# 4 Dec 2026 — SURPRISE ME AND THE PLACES COUNTRY FILTER

Merged: **PR #154** → `4f18211`. Both gates passed (`content-gate`,
`hero-picture-gate`).

## BUG 2 — "SURPRISE ME DOES NOTHING ON PLACES AND ATTRACTIONS"

### The diagnosis (measured, not guessed)

| Cause | Evidence |
|---|---|
| **a) Place links 404** | The options linked to `/venues/<slug>`. There is NO `[slug]` route under `src/app/venues/` — the Places detail route is `/places/<slug]`. Every place "surprise" was a 404. |
| **b) Inactive attractions 404** | `getSurpriseData` fetched **116** attractions; **37** active, **79** inactive. `getAttractionBySlug` looks the row up with `is_active = true`, so 79 of them linked to a 404. |
| **c) Not mounted at all** | `SurpriseMe` was mounted **only** on the homepage. `/places` and `/attractions` had no control. |
| **d) Unfiltered venues** | The venue query had no `status`/`is_hidden` filter, so the picker could offer a venue the Places page does not list. |

Cause **c** was the headline symptom; **a** and **b** were what made the
picker broken even after mounting it.

### The fix

- `<SurfaceSurpriseMe>` — a new client component that mounts the picker on a
  surface and draws **only** from that surface's *currently filtered set*, so
  it respects every filter the visitor has applied (search, category, area,
  date, country).
- Mounted on **Events**, **Places** and **Attractions**.
- Place hrefs → `/places/<slug>`; attractions → active only; venues →
  approved + visible only.
- **Country scope:** Bahrain is the default on **every** surface, including
  Events. A country chosen in the Places filter is honoured instead.
- **Never the same item twice in a row.**
- **Never fails silently:** an empty filtered set shows a message telling the
  visitor to widen their filters.

### The audit — `scripts/audit/surprise-me-audit.mjs` — **27/27 PASS**

```
PASS  events        button present · opens · result resolves 200 · right
                    surface · no repeat in a row
PASS  places        button present · opens · result resolves 200 · right
                    surface · no repeat in a row
PASS  attractions   button present · opens · result resolves 200 · right
                    surface · no repeat in a row
PASS  country       API defaults to Bahrain only · ?country=Bahrain = the
                    same set · an empty country returns no rows · UAE and
                    Saudi chips disabled · Bahrain chip enabled ·
                    ?country=bahrain applied on load · round-trips through
                    the URL · survives a refresh
```

### Two real traps found while testing this

1. **`useSearchParams()` outside a Suspense boundary makes the App Router
   skip that subtree.** The picker was silently absent on `/places` because
   it read the country from the URL itself. Fixed by taking the country as a
   **prop** from the parent, which already has the search params.
2. **The existing URL-sync effect on `/places` rebuilt the query string from
   scratch and wiped `?country=`.** That is why the selection did not survive
   a refresh. Fixed by keeping the country in that effect, and tracking
   whether it was *explicitly* chosen so a plain `/places` visit is not
   rewritten.

## BUG 3 — THE PLACES COUNTRY SELECTOR

### THE DATA WAS CHECKED BEFORE THE CONTROL WAS SHIPPED

`venues` had **no country column at all**. Added — nullable, backfilled to
`Bahrain`, nothing dropped or rewritten:

| Country | Approved + visible venues |
|---|---|
| **Bahrain** | **13** |
| UAE | **0** |
| Saudi Arabia | **0** |

`attractions` has **no country column and no country data either**, so
**Attractions is left Bahrain-only** rather than given a dead control.

### Because UAE and Saudi Arabia have no rows, their chips are rendered
### DISABLED with their count of zero — so the control never leads to an
### empty page. The moment that data exists the chips work with no further
### code change.

The chips match the visual pattern of the homepage's international country
row. The selection lives in `?country=`, so the view is shareable, survives a
refresh and a back-button press, and Surprise Me reads it.

**Nothing was inferred.** The country comes from a real column with real
values; the free-text `area` field was never used to guess one.

## REGRESSION — desktop 1440, tablet 1024 and phone 390

Re-checked on `/`, `/places`, `/events` and `/attractions`:
no header clipping, no nav clipping, no document-level overflow, no page
errors. **Desktop 1440 and phone 390 both re-checked.**

## NOT DONE — FOUND, NOT FIXED

- **UAE and Saudi Arabia have no Places data.** The chips ship disabled.
  Populating them is a data task, not a UI task. Shareef's call.
- **The homepage international row offers UAE, Qatar, Saudi Arabia and UK**,
  while Places is specified as Bahrain, UAE, Saudi Arabia. Built exactly the
  three specified. Flagged for alignment.
- **Attractions has no country data**, so it stays Bahrain-only.
- **Bug 4 (footer social icons)** — not started. It is step 6.
- **site-health additions for Bugs 2 and 3** — not yet added to
  `site-health.mjs`; the coverage lives in `scripts/audit/surprise-me-audit.mjs`
  for now. That wiring is the next step.

---
---

# 4 Dec 2026 (later) — THE FOOTER SOCIAL ICONS AND THE SITE-HEALTH GUARDS

Merged: **PR #156** → `1164100` (footer) · **PR #157** → `46c9830` (site-health).

## BUG 4 — THE FOOTER SOCIAL ICONS

### THE DIAGNOSIS — it was NOT an icon library that failed

The footer rendered:

```jsx
<span className="text-xl">📸</span>   // Instagram
<span className="text-xl">👤</span>   // Facebook
```

These were **hand-written emoji in the JSX**. They were never real icons
that broke — they were emoji standing in for a mark that was never drawn.
The icon library is fine: lucide-react renders correctly everywhere else,
and the header matrix passes with real SVG icons. So this was a placeholder
that was never replaced, not a rendering failure.

The same pattern was swept for and one more instance was found and fixed:
the **newsletter template** (generated email HTML) also used the 📸 emoji
for its Instagram link.

### WHAT CHANGED

| | |
|---|---|
| Facebook icon and link | **DELETED** — not hidden, not commented out |
| Instagram glyph | **The real Instagram mark**, inline SVG committed to the repo — no emoji, no CDN hotlink, no icon font |
| Link | `https://www.instagram.com/bh.nights/` — **verified http=200** |
| Attributes | `target="_blank" rel="noopener noreferrer" aria-label="Bahrain Nights on Instagram"` |
| JSON-LD `sameAs` | the `facebook.com/BahrainNights` entry **removed**; the Instagram entry is the real bh.nights account |
| Last Facebook link | the share target on the regional article page — removed; Twitter and WhatsApp share targets untouched |
| `og:` / `twitter:` | checked — neither carried a Facebook link |

**Not touched, deliberately:** the `venues.facebook` column and the admin
venue form. Those are a *venue's own* Facebook page — real per-venue data,
not a Bahrain Nights account.

**VERIFIED in production** at desktop 1440, tablet 768, tablet 1024 and
phone 390: exactly **one** social icon, `svgs: 1`, `emoji: false`, the
correct href, target, rel and aria-label. **No Facebook link** in the
emitted HTML of the homepage or the regional pages. The only remaining
mentions of the word are FAQ prose about ticket sales — not links.

## THE SITE-HEALTH GUARDS — checks 14 and 15

- **Check 14** — re-runs `scripts/audit/header-nav-matrix.mjs`: at 768,
  834 and 1024 every top-level nav item is present in the DOM and visible,
  no header element clips its children, every dropdown opens on tap and
  every child item is inside the viewport.
- **Check 15** — re-runs `scripts/audit/surprise-me-audit.mjs`: Surprise Me
  returns a valid, resolvable URL on Events, Places and Attractions, it
  returns Bahrain items only when no country is selected, and the Places
  country parameter round-trips through the URL.

Both run the audit scripts that were already built and proven, so there is
**one** implementation of each assertion rather than two that can drift
apart. The run fails on any of them.

### TWO LATENT BUGS FOUND WHILE WIRING THIS IN

1. **`--report <path>` was being parsed as the BASE URL.** The base-URL
   picker took the first argument not starting with `--`, which was the
   report *path*. The run then checked the site against
   `reports/site-health-2026-12-04.md` and failed every check in a way
   that looks like a broken site.
2. **The audit sub-process ran from the wrong directory**, so it reported
   `MODULE_NOT_FOUND` and the checks failed with no useful reason. Now the
   cwd is the repo root, and a failing audit reports *why*.

## THE LATEST PRODUCTION RUN

```
1.  sitemap routes return 200 .............. PASS  974 routes, 0 non-200
2.  zero 404 images site-wide .............. FAIL  3 broken  (see below)
3.  cinema + regional trailers mount ........ PASS
4.  homepage renders the 4 sections ......... PASS
5.  no JS console errors .................... PASS
6.  event card links resolve ............... PASS
7.  mobile 390px: no horizontal scroll ..... PASS
8.  homepage mobile LCP .................... PASS  2168 ms (≤ 2500)
9.  sitemap + robots valid ................. PASS
10. no invented times ...................... PASS  45 events, 0 problems
11. no duplicate published events .......... PASS  45 events, 0 pairs
12. no blank images, no raw alt text ....... PASS  69 images, 0 problems
13. the counters agree ..................... PASS  hero 45/434 · /events 45
                                                  · /international 434
                                                  · /regional 434
14. header navigation at tablet widths ..... PASS  68/68
15. Surprise Me on every surface .......... PASS  27/27
```

## FOUND — NOT FIXED

- **Check 2 failed on 3 `image.tmdb.org` posters on /cinema** — a
  **transient upstream fetch failure**, not a broken image. All three
  return **http=200** when fetched immediately afterwards:
  `xBw8gSPWZLYP9T58f1S9uLnjE6o.jpg`,
  `3yG1gcbTUFueYZh5NE0ReLRAe6U.jpg`,
  `5JykVg5yWm5QiFyeEBq3diDmI5.jpg`.
  A single retry on the image fetch would stop a network blip from failing
  the daily run. Not changed — it is outside this brief.
- **UAE and Saudi Arabia have no Places data.** The chips ship disabled.
- **The homepage international row offers UAE, Qatar, Saudi Arabia and UK**,
  while Places is Bahrain, UAE, Saudi Arabia. Built exactly the three
  specified; flagged for alignment.
- **Attractions has no country data**, so it stays Bahrain-only.
- **The `venues.facebook` column** is kept — a venue's own page.
- **FAQ prose on the homepage** mentions Facebook among "our social media
  platforms" for ticket sales. It is prose, not a link, and was left alone.
