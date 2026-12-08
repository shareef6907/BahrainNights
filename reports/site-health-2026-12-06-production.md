# BahrainNights site health — 2026-12-06

**Target:** https://www.bahrainnights.com
**Result:** ❌ FAIL (4 check(s) failed)

| # | check | result | detail |
|---|---|---|---|
| 1 | sitemap routes return 200 | ✅ PASS | 911 routes checked, 0 non-200 |
| 2 | zero 404 images site-wide | ❌ FAIL | 1 broken image(s) |
| 3 | cinema + regional trailers mount | ✅ PASS | 0 problem(s) |
| 4 | homepage renders the 4 sections in order | ✅ PASS | 0 problem(s) |
| 5 | no JS console errors | ✅ PASS | 0 error(s) |
| 6 | event card links resolve | ✅ PASS | 0 broken |
| 7 | mobile 390px: no horizontal scroll | ✅ PASS | 0 problem(s) |
| 8 | homepage mobile LCP | ❌ FAIL | 3692 ms (target ≤ 2500 ms) · element: P  |
| 9 | sitemap + robots valid and current | ✅ PASS | 911 urls · lastmod 2026-12-05T22:45:48.697Z |
| 10 | no invented times | ✅ PASS | 41 events checked, 0 problem(s) |
| 11 | no duplicate published events | ✅ PASS | 41 events checked, 0 duplicate pair(s) |
| 12 | no blank images, no raw alt text | ✅ PASS | 54 image(s), 11 placeholder(s), 0 card(s) with nothing |
| 13 | the counters agree | ✅ PASS | hero 41/366 · /events 41 · /international 366 · /regional 366 |
| 14 | header navigation at tablet widths | ❌ FAIL | 65/66 checks — every nav item present and visible, no header clipping, every dropdown opens on tap and scrolls internally |
| 15 | Surprise Me resolves on every surface | ❌ FAIL | 47/48 checks — a resolvable URL on Events, Places and Attractions; Bahrain-only by default; the country parameter round-trips |

## Failures

### 2. zero 404 images site-wide

1 broken image(s)

- /events → 404 https://image.tmdb.org/t/p/w500/images/event-placeholder.svg

### 8. homepage mobile LCP

3692 ms (target ≤ 2500 ms) · element: P 

### 14. header navigation at tablet widths

65/66 checks — every nav item present and visible, no header clipping, every dropdown opens on tap and scrolls internally

- FAIL  iPad Pro 12.9 port (1024x1366)
- FAIL compact menu opens on tap — did not open

### 15. Surprise Me resolves on every surface

47/48 checks — a resolvable URL on Events, Places and Attractions; Bahrain-only by default; the country parameter round-trips

- FAIL no page errors — Error: Minified React error #418; visit https://react.dev/errors/418?args[]=text&args[]= for the full message or use the non-minified dev environment for full e
- FAIL  places (/places)

