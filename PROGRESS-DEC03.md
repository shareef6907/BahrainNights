# PROGRESS — Dec 3 Job (Homepage Rebuild / Poster Fix / Protected Code / Site Health / Bahrain Calendar)

**Worktree:** `/Users/shareefali/bn-dec03`
**Branch:** `nova/dec03-homepage-rebuild`
**Base:** `origin/main` @ `cb5f1e4`
**Started:** 2026-12-03 08:33 BHR

> Resume rule: on restart, read this file and continue from the last completed phase.
> Do NOT restart from Phase 1.

## PHASE STATUS
- Phase 1 (freeze trailer code) — ✅ DONE · PR #133 · CI: startup_failure (GitHub-side)
- Phase 2 (homepage layout) — 🔄 IN PROGRESS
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
(nothing yet)
