# BahrainNights site health — 2026-12-03

**Target:** https://www.bahrainnights.com
**Result:** ❌ FAIL (1 check(s) failed)

| # | check | result | detail |
|---|---|---|---|
| 1 | sitemap routes return 200 | ✅ PASS | 974 routes checked, 0 non-200 |
| 2 | zero 404 images site-wide | ❌ FAIL | 3 broken image(s) |
| 3 | cinema + regional trailers mount | ✅ PASS | 0 problem(s) |
| 4 | homepage renders the 4 sections in order | ✅ PASS | 0 problem(s) |
| 5 | no JS console errors | ✅ PASS | 0 error(s) |
| 6 | event card links resolve | ✅ PASS | 0 broken |
| 7 | mobile 390px: no horizontal scroll | ✅ PASS | 0 problem(s) |
| 8 | homepage mobile LCP | ✅ PASS | 2168 ms (target ≤ 2500 ms) · element: P  |
| 9 | sitemap + robots valid and current | ✅ PASS | 974 urls · lastmod 2026-12-03T15:59:14.577Z |
| 10 | no invented times | ✅ PASS | 45 events checked, 0 problem(s) |
| 11 | no duplicate published events | ✅ PASS | 45 events checked, 0 duplicate pair(s) |
| 12 | no blank images, no raw alt text | ✅ PASS | 69 image(s), 0 placeholder(s), 0 card(s) with nothing |
| 13 | the counters agree | ✅ PASS | hero 45/434 · /events 45 · /international 434 · /regional 434 |
| 14 | header navigation at tablet widths | ✅ PASS | 68/68 checks — every nav item present and visible, no header clipping, every dropdown opens on tap and scrolls internally |
| 15 | Surprise Me resolves on every surface | ✅ PASS | 27/27 checks — a resolvable URL on Events, Places and Attractions; Bahrain-only by default; the country parameter round-trips |

## Failures

### 2. zero 404 images site-wide

3 broken image(s)

- /cinema → ERR https://image.tmdb.org/t/p/w500/xBw8gSPWZLYP9T58f1S9uLnjE6o.jpg (fetch failed)
- /cinema → ERR https://image.tmdb.org/t/p/w500/3yG1gcbTUFueYZh5NE0ReLRAe6U.jpg (fetch failed)
- /cinema → ERR https://image.tmdb.org/t/p/w500/5JykVg5yWm5QiFyeEBq3diDmI5.jpg (fetch failed)

