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

## PHASE STATUS
- Phase 1 (freeze trailer code) — ✅ DONE · PR #133 · CI: startup_failure (GitHub-side)
- Phase 2 (homepage layout) — ✅ COMPLETE (commit 7dafb64)
- Phase 3 (poster guarantee) — ⬜ PENDING
- Phase 4 (homepage speed) — ⬜ PENDING
- Phase 5 (site-health script + daily duty) — ⬜ PENDING
- Phase 6 (Bahrain Calendar scraper) — ⬜ PENDING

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
