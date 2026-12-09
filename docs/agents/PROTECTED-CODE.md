# PROTECTED-CODE.md — BahrainNights frozen code

**Created:** 2026-12-03 by Shareef's instruction (Nova implementing)
**Repo:** shareef6907/BahrainNights
**Applies to:** every agent — Nova, Max, GM, and the Premiera agent.

---

## Why this file exists

The cinema-page trailer and the regional/GCC-page trailer **work perfectly right now.**
They have broken repeatedly in the past (Feb 2026, Jun 2026, Nov 2026 incidents) and each
break cost a full day of recovery. As of 3 Dec 2026 they are **frozen.**

---

## THE RULE (verbatim — reproduce this wording wherever you copy it)

> These files are FROZEN. No agent may edit, refactor, rename, move, reformat or
> 'clean up' these files. If a change appears necessary, STOP and ask Shareef in chat
> with the specific reason and the exact diff proposed. This applies to drive-by edits
> during unrelated work, including SEO, performance and lint passes.

---

## TIER 1 — FULLY FROZEN FILES

**No edit of any kind to these files.** Not a rename, not a reformat, not an import
reorder, not a "tiny" typo fix. If a task requires touching one of them, the task is
blocked until Shareef approves a specific diff in chat.

| Path | What it does |
|---|---|
| `src/components/cinema/TrailerPlayer.tsx` | The actual YouTube player. Poster facade → iframe on interaction. Reduced-motion guard. **The single most break-prone file in the repo.** |
| `src/components/cinema/TrailerModal.tsx` | The modal shell that mounts `TrailerPlayer` (cinema page + homepage). Extracts the video id. |
| `src/lib/cinema/trailer.ts` | `getYouTubeVideoId()` + `hasPlayableTrailer()` — the playability predicates every surface calls. |
| `src/lib/cinema/use-prefers-reduced-motion.ts` | `usePrefersReducedMotion()` — read by every trailer surface before autoplay. |
| `src/lib/cinema/featured-trailers.ts` | `getFeaturedTrailers()` — the admin-curated trailer rotation used by the international header. |
| `src/components/cinema/NetflixHero.tsx` | Cinema-page hero. Mounts `TrailerPlayer` eagerly (above the fold). |
| `src/components/regional/RegionalTrailerHero.tsx` | Regional/GCC hero. Mounts `TrailerPlayer`. |
| `src/components/international/InternationalTrailerHeader.tsx` | International/GCC header. Mounts `TrailerPlayer`. |
| `src/app/cinema/layout.tsx` | Eager-hero + YouTube preconnect declarations for `/cinema`. |
| `src/app/regional/layout.tsx` | YouTube preconnect declarations for `/regional`. |

## TIER 2 — PROTECTED REGIONS

These files contain trailer logic among other work. **The trailer logic is frozen; the
rest of the file may be edited by a task that has a legitimate reason.** When editing
these files you must not alter, reorder, rename or reformat the protected region.

| Path | Protected region |
|---|---|
| `src/app/cinema/page.tsx` | `getFeaturedTrailers()` + the `hasPlayableTrailer()` filters that decide which films enter the hero rotation. |
| `src/app/regional/page.tsx` | `getRegionalTrailerFilms()` + its `hasPlayableTrailer()` filter. |
| `src/app/international/page.tsx` | `getFeaturedTrailers()` call + the `trailerFilms` mapping passed to the header. |
| `src/components/cinema/CinemaPageClient.tsx` | The `isTrailerModalOpen` state + the `<TrailerModal>` mount. |
| `src/app/regional/RegionalPageClient.tsx` | The `<RegionalTrailerHero movies={trailerFilms} />` mount. |
| `src/app/international/InternationalPageClient.tsx` | The `<InternationalTrailerHeader films={trailerFilms} />` mount. |
| `src/components/cinema/MovieCard.tsx` | The `hasPlayableTrailer()` trailer-button blocks. |
| `src/components/cinema/MovieModal.tsx` | The `hasPlayableTrailer()` trailer-button block + `onTrailerClick` wiring. |
| `src/components/cinema/FeaturedMovie.tsx` | The `hasPlayableTrailer()` trailer-button block. |
| `src/components/home/HomePageClient.tsx` | The `hasPlayableTrailer()` trailer-button blocks + the `<TrailerModal>` mount. |

**Tier 2 note (important, resolves a real conflict):** Shareef's 3 Dec 2026 poster work
explicitly requires a shared `<PosterImage>` component to be used by every movie card and
the movie modal. **That is permitted.** The poster work must not change the trailer
button, the playability predicate, or the modal wiring in these same files. `MovieModal.tsx`
and `MovieCard.tsx` may receive `<PosterImage>`; their trailer blocks may not change.

---

## Explicitly NOT frozen

- `src/components/cinema/*` other files (e.g. `GenreRow.tsx`) — not trailer code.
- `src/app/page.tsx` — the homepage server component. It *selects* `trailer_url`/`trailer_key`
  columns but does not render or play a trailer.
- `scripts/sync-cinema.ts` and the rest of the cinema sync — the **ingest** pipeline is
  explicitly in scope for the poster ingest-guard work. The freeze is on **rendering and
  playback**, not on ingestion.
- Poster/backdrop image rendering anywhere — explicitly in scope for the poster work.

---

## REMOVED BY SHAREef'S DECISION — DO NOT REINSTATE

> Explore by Category and Trending This Week were removed by Shareef's decision on
> 3 Dec 2026. Do not reinstate them during SEO or engagement work.

- **"Explore by Category"** — the 6-tile grid (Dining / Nightlife / Events / Cinema /
  Family / Sports) plus the "Explore Everything" button.
- **"Trending This Week"** — the Top 5 Venues / Top 3 Events toggle block. It rendered
  "0 views this week" with an empty row.

### Also removed from the homepage in the same rebuild (3 Dec 2026)

The rebuild brief asked for **exactly four sections** — Header, Cinema, Upcoming Local
Events, International / GCC Events. Everything that sat between those anchors was cut,
with its data fetches, not hidden:

| Removed | Was | Data fetch deleted with it |
|---|---|---|
| Premium Ad Slider | the homepage's only ad slot (`placement=slider`) | `AdBanner` deferred mount + `showAds` timer |
| "Happening Now" | live countdown strip | `getHappeningNowEvents()` (6 rows/day) |
| "Tonight Quick View" | expandable tonight filter | shared `getHappeningNowEvents()` payload |
| "Your Favorites" bar | localStorage saved-items strip | none (client-only) |
| Category tile counts | 8 `COUNT(*)` queries | `getStats()` |

**Deleted component files** (do not re-add): `components/home/CategoryShowcase.tsx`,
`TrendingSection.tsx`, `HappeningNow.tsx`, `TonightQuickView.tsx`, `FavoritesBar.tsx`.

**Monetisation consequence:** the homepage no longer serves ads. `GET
/api/public/ads?targetPage=homepage&placement=slider` returned `{"ads":[]}` on 3 Dec
2026, so no live revenue was lost — but any future homepage ad must be placed in a
section that exists. `/offers` and `/places` keep their ad slots.

**SEO consequence:** the six category tiles were the only links to `/events?category=sports`
and `/attractions?category=family` in the *server-rendered* HTML (the header dropdowns
are hover/click-expanded, so a crawler never sees them). Both now have footer links:
`/events?category=sports` and `/events?category=family` in the Events column,
`/family-kids` in the Explore column.

**Kept, deliberately:** the hero (video masthead + the page's only `<h1>`) and the
"Tonight in Bahrain" / "This Weekend" sub-links. Removing the hero would have deleted
the homepage's only H1.

These were deleted from the codebase, not hidden. Do not restore them under any framing
(SEO, engagement, A/B test, "just temporarily"). The crawl paths to those category pages
are preserved via the header nav / footer, not via the grid.

---

## What to do when a task appears to need a frozen file

1. **Stop.** Do not open a branch that edits it.
2. Write the reason and **the exact proposed diff** into your daily log and into chat.
3. Wait for Shareef's approval **in chat**. Silence is not approval.
4. Only then edit — and if approved for one change, that approval covers **that change
   only**, not the file generally.

---

## Creating or repairing something a frozen file REFERENCES is not editing it

**Settled by Shareef, 6 December 2026. This is not a judgement call any more.**

> Creating or repairing something a frozen file *references* is not editing the
> frozen file, and needs no approval. **Fix the environment, never the frozen
> code.** Only a change to the bytes of a Tier 1 file is an escalation.

If frozen code points at something that does not exist, **supply what it
expects**:

| Frozen code expects | Supply it by |
|---|---|
| `/images/backdrop-placeholder.jpg` | **Creating the file.** The file is what is missing, not the reference. |
| a database column | adding the column (a migration, per the brief's §8 items) |
| a route | building the route |
| an environment variable | defining the variable |

**Worked example (6 Dec 2026).** `src/lib/cinema/featured-trailers.ts` is
Tier 1 and returns `/images/backdrop-placeholder.jpg` when a film has no
backdrop. That file did not exist in `/public`, so it 404'd — and the live
`/international` payload carried the broken path:

```
"title":"How to Rob a Bank","trailerKey":"ORxw68y3lyw",
"poster":"https://assets.voxcinemas.com/posters/P_HO00013184_1780638298100.jpg",
"backdrop":"/images/backdrop-placeholder.jpg"
```

The Tier 1 file was **not edited**. The two files it returns were created
(`public/images/movie-placeholder.jpg`, `public/images/backdrop-placeholder.jpg`),
in the site's own house style, and the path went from HTTP 404 to HTTP 200.
The frozen file's bytes did not change.

**What still IS an escalation:** editing a Tier 1 file's bytes — even a
one-character change, even a reformat, even an added import.

---

## Enforcement

`scripts/site-health.mjs` (added 3 Dec 2026) contains a **trailer smoke test**: it loads
`/cinema`, `/regional` and `/international`, asserts the trailer element mounts, and
asserts the video/iframe source resolves. Run it daily as part of the 06:30 BHR
BahrainNights job. A trailer regression caused by a change somewhere else will be caught
there rather than discovered by a user.
