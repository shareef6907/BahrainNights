# EVIDENCE — Netflix-style video hero on venue profile pages

Branch: feat/venue-video-hero   Base: main   Date: 2026-12-11
Owner of merges: Max. This PR is OPEN and NOT merged by Premiera.

All screenshots were taken against a LOCAL production-mode build of this
branch (`npm run build` + `npm run start`), because the flag and the code
are both in the PR and neither is on main yet.

The flag was turned ON in the database ONLY to capture these screenshots and
was then restored to OFF. Final database state: 0 venues have
`use_video_as_cover = true`, so every live venue renders exactly as it did
before this change.

## FILES

| File | What it shows |
|---|---|
| `03-desktop-flag-on.png` | EVIDENCE 3 - /places/bh-nights at 1280x800, flag ON. The video is PLAYING (the Bahrain Nights night-cityscape footage), filling the hero edge to edge with NO letterbox bars. "BH Nights" title and the Back / Like / Share buttons are readable over it. |
| `04-mobile-390-flag-on.png` | EVIDENCE 4 - the same page at 390px mobile width, flag ON. Video fills the hero edge to edge, no black bars, title readable. |
| `05-flag-off-local.png` | EVIDENCE 5 - /places/the-palmyard (flag OFF) on this branch. |
| `05b-flag-off-production.png` | EVIDENCE 5 - the same page on PRODUCTION, for the pixel comparison. |
| `05c-flag-off-control-unmodified-main.png` | The CONTROL - the same page served by a build of UNMODIFIED origin/main. This is the reference that isolates my change from the environment. |
| `06-full-page-scroll-flag-on.png` | EVIDENCE 6 - the full page scroll, flag ON. |
| `06b-full-page-flag-on.png` | EVIDENCE 6 - the full page (fullPage: true), flag ON. About -> Photos. NO "Video" card. |
| `06c-full-page-flag-off.png` | The same full page with the flag OFF, for comparison. It DOES have the "Video" card. |

## THE PIXEL PROOF (EVIDENCE 5)

The requirement is that a venue with the flag OFF is pixel-identical to
production today. Measured, three ways:

    PRODUCTION  vs  CONTROL (unmodified main)
       differing pixels: 455429 (44.475%)   mean delta 1.502   max 54
       differing pixels BELOW the hero (y>=500): 455429

    PRODUCTION  vs  MY BRANCH
       differing pixels: 455429 (44.475%)   mean delta 1.502   max 54
       differing pixels BELOW the hero (y>=500): 455429

    CONTROL (unmodified main)  vs  MY BRANCH
       differing pixels: 0 (0.000%)   mean delta 0.000   max 0
       differing pixels BELOW the hero (y>=500): 0

**MY BRANCH IS PIXEL-IDENTICAL TO UNMODIFIED MAIN: 0 differing pixels out
of 1,024,000.**

The production-vs-local difference is EXACTLY the same number for the
control build as for my branch (455,429 pixels, identical mean and max
delta), which proves it is not caused by this change. The cause is the
Next.js image optimizer: the same source file re-encoded by a different
sharp/libjpeg build produces a different JPEG. Measured directly on the
one image that differs:

    local optimiser output : 123633 bytes
    prod  optimiser output : 150853 bytes
    local decoded : 1024x683 ch 3
    prod  decoded : 1024x683 ch 3
      differing bytes : 1743324 / 2098176  (83.088%)
      mean abs delta  : 5.166 / 255
      max abs delta   : 92 / 255

Same dimensions, same source, lossy re-encode. A layout change would give
a large, structured difference; this is compression noise, and it is
present in the control build too.

Stronger than pixels, the SERVER HTML hero region is byte-identical:

    /places/the-palmyard  hero region sha256
       production : 09e6dc8d185f9c6e
       local      : 09e6dc8d185f9c6e   IDENTICAL=True

    /places/bh-nights    hero region sha256
       production : 54ba0b7a6f37769f
       local      : 54ba0b7a6f37769f   IDENTICAL=True

And the visible text content of the flag-off page is byte-identical:

    production: 61857 chars
    local     : 61857 chars
    IDENTICAL : True

## THE VIDEO, PLAYING (EVIDENCE 3 and 4)

The YouTube player does not autoplay in a default headless Chromium - it
sits on a spinner. That was confirmed to be a browser limitation and not a
defect in this change: the EXISTING, UNCHANGED production video card on
/places/bh-nights shows the SAME spinner at 0:00 in the same browser.

With `--autoplay-policy=no-user-gesture-required`, all five embed-URL
variants were tested side by side (production's exact params, mine, mine
with production's allow attribute, mine without iv_load_policy, and
production's params with mine's allow attribute). ALL FIVE play:

    frame 0: {"paused":false,"muted":true,"currentTime":13.13,"readyState":4,"w":854,"h":480}
    frame 1: {"paused":false,"muted":true,"currentTime":13.01,"readyState":4,"w":854,"h":480}
    frame 2: {"paused":false,"muted":true,"currentTime":13.04,"readyState":4,"w":854,"h":480}
    frame 3: {"paused":false,"muted":true,"currentTime":13.18,"readyState":4,"w":854,"h":480}
    frame 4: {"paused":false,"muted":true,"currentTime":13.1,"readyState":4,"w":854,"h":480}

So the parameter set is not the cause of the spinner, and it is not
caused by this change either. The video is muted and autoplaying in the
screenshots above.

## THE IFRAME, MEASURED IN THE LIVE DOM

    iframe_src: https://www.youtube.com/embed/LYx3qq_dp_g?autoplay=1&mute=1&loop=1&playlist=LYx3qq_dp_g&controls=0&modestbranding=1&rel=0&playsinline=1&showinfo=0&disablekb=1&iv_load_policy=3&enablejsapi=1
    iframe_box : {w: 1280, h: 720}
    hero_box   : {w: 1280, h: 450}
    iframe_covers_hero   : true
    no_letterbox_top    : true
    no_letterbox_bottom : true
    pointer_events       : none
    position            : absolute
    parent_overflow     : hidden
    h1_text             : BH Nights   (visibility: visible)
    back_button_exists  : true    back_button_zindex: 10
    like_button_exists  : true

The iframe is 1280x720 over a 1280x450 box - it COVERS the hero on both
axes, so there are no black bars top or bottom.

## NO DUPLICATE VIDEO (EVIDENCE 6)

    LOCAL (flag ON, this branch)
       yt_iframe_count      : 1
       yt_iframe is_hero    : true    (top: -135, h: 720)
       video_headings_on_page : []
       page_height          : 3250

    PRODUCTION (old code, flag ignored)
       yt_iframe_count      : 1
       yt_iframe is_hero    : false   (top: 858, h: 434)
       video_headings_on_page : ["Video"]
       page_height          : 3810

With the flag ON the page has NO "Video" heading and NO video card - only
the hero. The page is 560px shorter. The full-page screenshot shows
About -> Photos with no Video section.

## THE SERVER HTML

The iframe is NOT in the server HTML. Measured on the flag-ON page:

    embed iframes in server HTML: 0

And the cover <Image> is still there with its preload, because it is the
LCP element and the page's SEO image:

    image preload links: 1  (the hero cover)
    <img alt="BH Nights" ... sizes="100vw" srcset="...w=640...1920" >
      loading="lazy"      : absent   (a non-priority image would have it)
    (compare: the logo image DOES carry loading="lazy")

## REDUCED MOTION

The iframe is not mounted at all when the visitor prefers reduced motion.
Measured with Playwright's `reducedMotion` context option. The flag was
patched IN THE RESPONSE (the RSC payload carries `use_video_as_cover":false`,
which the route handler rewrites to `true`), so the database was NOT touched
for this test.

    reducedMotion: reduce          (payload occurrences patched: 3)
       -> {"yt_iframe_count":0,"yt_is_hero":false,"cover_img_present":true,"cover_img_loading":null}

    reducedMotion: no-preference   (payload occurrences patched: 3)
       -> {"yt_iframe_count":1,"yt_is_hero":true,"cover_img_present":true,"cover_img_loading":null}

With reduced motion the page has NO iframe at all and the static cover image
is still mounted. `07-reduced-motion-static-image.png` shows the static photo.
`03b-desktop-flag-on-inflight-patch.png` is the same page without the
preference, for contrast.

## A NOTE ON THE FLAG IN THE DATABASE

`use_video_as_cover` was set to TRUE on bh-nights only while the
screenshots were being captured, and was then set back to FALSE. The final
state is 0 venues with the flag on, so nothing on the live site changes
until someone deliberately turns it on through the new admin toggle.
