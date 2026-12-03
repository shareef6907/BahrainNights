# BahrainNights site health — 2026-12-03

**Target:** https://www.bahrainnights.com
**Result:** ❌ FAIL (5 check(s) failed)

| # | check | result | detail |
|---|---|---|---|
| 1 | sitemap routes return 200 | ✅ PASS | 971 routes checked, 0 non-200 |
| 2 | zero 404 images site-wide | ❌ FAIL | 32 broken image(s) |
| 3 | cinema + regional trailers mount | ✅ PASS | 0 problem(s) |
| 4 | homepage renders the 4 sections in order | ❌ FAIL | 3 problem(s) |
| 5 | no JS console errors | ❌ FAIL | 23 error(s) |
| 6 | event card links resolve | ✅ PASS | 0 broken |
| 7 | mobile 390px: no horizontal scroll | ❌ FAIL | 1 problem(s) |
| 8 | homepage mobile LCP | ❌ FAIL | 4584 ms (target ≤ 2500 ms) · element: SPAN  |
| 9 | sitemap + robots valid and current | ✅ PASS | 971 urls · lastmod 2026-12-02T05:55:13.255Z |

## Failures

### 2. zero 404 images site-wide

32 broken image(s)

- / → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F07_heritage_rashayan.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F07_heritage_rashayan.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FBahrain_Jazz_Fest_2026_ver.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F08_farmers2.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FBetween_Memory_and_Matter_3.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FIRONMAN_70.3_Bahrain_2026.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FJohn_Achkar.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FAbdulmajeed_Abdullah.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FRaffah_Media_Festival.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FNational_Day_Festival2.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F11_compressed.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FHawa_Al_Manama2.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FCelebrate_Bahrain_Shopping_Festival_2.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FMN_2026_v.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FWinter_Village_ver.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FCelebrate_Bahrain_Closing_Festivities.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FAwali_Exhibition_3.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F15_andre.webp&w=1920&q=75
- /events → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FIsa_Al_Kabeer_Exhibition.webp&w=1920&q=75
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F07_heritage_rashayan.webp&w=1920&q=60
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FBahrain_Jazz_Fest_2026_ver.webp&w=1920&q=60
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F08_farmers2.webp&w=1920&q=60
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=1920&q=60
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FIRONMAN_70.3_Bahrain_2026.webp&w=1920&q=60
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FJohn_Achkar.webp&w=1920&q=60
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FAbdulmajeed_Abdullah.webp&w=1920&q=60
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FRaffah_Media_Festival.webp&w=1920&q=60
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FNational_Day_Festival2.webp&w=1920&q=60
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FHawa_Al_Manama2.webp&w=1920&q=60
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FCelebrate_Bahrain_Closing_Festivities.webp&w=1920&q=60
- /regional → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F15_andre.webp&w=1920&q=60

### 4. homepage renders the 4 sections in order

3 problem(s)

- missing section(s): Upcoming Local Events, International / GCC Events
- removed section is back: "Explore by Category"
- "Upcoming Local Events" heading not found

### 5. no JS console errors

23 error(s)

- /: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F07_heritage_rashayan.webp&w=384&q=75
- /: Failed to load resource: the server responded with a status of 401 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F07_heritage_rashayan.webp&w=384&q=75
- /: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F07_heritage_rashayan.webp&w=384&q=75
- /: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2F07_heritage_rashayan.webp&w=384&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /events: Failed to load resource: the server responded with a status of 401 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FTrevor_Noah_Live_Comedy_Show.webp&w=640&q=75
- /regional: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FBahrain_Jazz_Fest_2026_ver.webp&w=384&q=60
- /regional: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FBahrain_Jazz_Fest_2026_ver.webp&w=384&q=60
- /regional: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FBahrain_Jazz_Fest_2026_ver.webp&w=384&q=60
- /regional: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FBahrain_Jazz_Fest_2026_ver.webp&w=384&q=60
- /regional: Failed to load resource: the server responded with a status of 400 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FBahrain_Jazz_Fest_2026_ver.webp&w=384&q=60
- /regional: Failed to load resource: the server responded with a status of 401 () → 400 https://www.bahrainnights.com/_next/image?url=https%3A%2F%2Ftourismbh.com%2Fuploads%2Fbahrain-calendar%2FBahrain_Jazz_Fest_2026_ver.webp&w=384&q=60

### 7. mobile 390px: no horizontal scroll

1 problem(s)

- /: 2 element(s) overflow the viewport and are NOT clipped by an ancestor → div. (NOT clipped) | a.group flex gap-4 p-4 rounded-2xl border  (NOT clipped)

### 8. homepage mobile LCP

4584 ms (target ≤ 2500 ms) · element: SPAN 

