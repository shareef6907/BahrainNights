# BahrainNights site health — 2026-12-03

**Target:** reports/site-health-2026-12-04.md
**Result:** ❌ FAIL (8 check(s) failed)

| # | check | result | detail |
|---|---|---|---|
| 1 | sitemap routes return 200 | ❌ FAIL | no sitemap found |
| 2 | zero 404 images site-wide | ✅ PASS | 0 broken image(s) |
| 3 | cinema + regional trailers mount | ❌ FAIL | 2 problem(s) |
| 4 | homepage renders the 4 sections in order | ❌ FAIL | 2 problem(s) |
| 5 | no JS console errors | ✅ PASS | 0 error(s) |
| 6 | event card links resolve | ❌ FAIL | 1 broken |
| 7 | mobile 390px: no horizontal scroll | ✅ PASS | 0 problem(s) |
| 8 | homepage mobile LCP | ❌ FAIL | not measured |
| 9 | sitemap + robots valid and current | ❌ FAIL | 0 urls · lastmod n/a |
| 10 | no invented times | ✅ PASS | 0 events checked, 0 problem(s) |
| 11 | no duplicate published events | ✅ PASS | 0 events checked, 0 duplicate pair(s) |
| 12 | no blank images, no raw alt text | ✅ PASS | 0 image(s), 0 placeholder(s), 0 card(s) with nothing |
| 13 | the counters agree | ✅ PASS | hero ?/? · /events ? · /international ? · /regional ? |
| 14 | header navigation at tablet widths | ❌ FAIL | the audit did not report a result |
| 15 | Surprise Me resolves on every surface | ❌ FAIL | the audit did not report a result |

## Failures

### 1. sitemap routes return 200

no sitemap found

### 3. cinema + regional trailers mount

2 problem(s)

- /cinema (cinema page trailer): no YouTube iframe after pressing play (iframes seen: 0)
- /regional (regional page trailer): no YouTube iframe after pressing play (iframes seen: 0)

### 4. homepage renders the 4 sections in order

2 problem(s)

- missing section(s): Cinema, Upcoming Local Events, International / GCC Events
- "Upcoming Local Events" heading not found

### 6. event card links resolve

1 broken

- no event links found on /events

### 8. homepage mobile LCP

not measured

### 9. sitemap + robots valid and current

0 urls · lastmod n/a

- sitemap fetch failed: Failed to parse URL from reports/site-health-2026-12-04.md/sitemap.xml
- robots fetch failed: Failed to parse URL from reports/site-health-2026-12-04.md/robots.txt

### 14. header navigation at tablet widths

the audit did not report a result

### 15. Surprise Me resolves on every surface

the audit did not report a result

