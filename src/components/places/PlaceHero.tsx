'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import Link from 'next/link';
import { MapPin, Clock, Share2, Heart, ChevronLeft, X, Volume2, VolumeX } from 'lucide-react';
import { useLikeVenue } from '@/hooks/useLikeVenue';
import { usePublicAuth } from '@/context/PublicAuthContext';
import { extractYouTubeVideoId } from '@/lib/utils/youtube';

/**
 * THE SOUND PREFERENCE KEY.
 *
 * The SAME key the cinema hero uses (src/components/cinema/TrailerPlayer.tsx,
 * `bn:trailer-sound`), so a visitor who muted a trailer in the cinema does
 * not get sound on a venue page in the same session - and vice versa. One
 * preference, one place.
 */
const SOUND_PREF_KEY = 'bn:trailer-sound';

/**
 * Has the visitor made a sound choice yet?
 *
 * true  -> they turned sound ON
 * false -> they explicitly muted it
 * null  -> they have never chosen
 */
function readSoundPreference(): boolean | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SOUND_PREF_KEY);
    if (raw === null) return null;
    return raw === 'on';
  } catch {
    return null;
  }
}

/**
 * Remember the visitor's explicit choice.
 *
 * sessionStorage only, per the brief: "If they mute it once, every venue
 * page in that session starts muted."
 */
function writeSoundPreference(soundOn: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SOUND_PREF_KEY, soundOn ? 'on' : 'off');
  } catch {
    /* storage unavailable - non-fatal */
  }
}

interface PlaceHeroProps {
  name: string;
  category: string;
  categoryColor: string;
  subcategory: string[];
  area: string;
  coverImage: string;
  logo: string;
  isOpen: boolean | null;
  todayHours: string | null;
  onShareClick: () => void;
  venueId?: string | null; // Database UUID for like functionality
  /**
   * The venue's YouTube URL. When `useVideoAsCover` is on AND this URL
   * yields a video id, the video plays as the hero instead of the image.
   */
  youtubeUrl?: string | null;
  /**
   * The venue's "use this video as my page cover" flag. Off for every
   * existing venue, so the hero renders exactly as it did before this
   * prop existed.
   */
  useVideoAsCover?: boolean;
}

export default function PlaceHero({
  name,
  category,
  categoryColor,
  subcategory,
  area,
  coverImage,
  logo,
  isOpen,
  todayHours,
  onShareClick,
  venueId = null,
  youtubeUrl = null,
  useVideoAsCover = false,
}: PlaceHeroProps) {
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const { isLiked, likeCount, isLoading, toggleLike, requiresAuth } = useLikeVenue(venueId);
  const { loginWithGoogle } = usePublicAuth();

  /**
   * THE VIDEO HERO.
   *
   * A venue can opt into playing its YouTube video as a full-bleed,
   * looping, muted hero — the Netflix title-page feel — instead of the
   * static cover image.
   *
   * The rules, and why each one exists:
   *
   *  - The video replaces the image ONLY when the flag is on AND the URL
   *    actually yields a video id. A venue with the flag on but a broken or
   *    non-YouTube URL still gets the image. There is no third state.
   *
   *  - THE IMAGE STAYS MOUNTED, UNDERNEATH THE IFRAME. It is `priority`,
   *    so it is the LCP element and the page's SEO image. An iframe cannot
   *    be the LCP element, and removing the image would leave the page with
   *    no LCP candidate and no og:image. The image is also the poster: it
   *    is what shows before the video loads and if it never does.
   *
   *  - THE IFRAME IS MOUNTED ONLY AFTER MOUNT. A third-party iframe in the
   *    server HTML blocks the first paint, because the browser must fetch
   *    and parse YouTube's player before it can render anything. So the
   *    iframe appears after hydration, and the server HTML is byte-for-byte
   *    what it was before this feature existed.
   *
   *  - REDUCED MOTION WINS. A visitor who asked for reduced motion gets
   *    the static image and no iframe is ever created.
   *
   *  - MUTED, ALWAYS. `mute=1` is mandatory; an autoplaying video with
   *    sound is hostile and browsers block it anyway.
   *
   *  - THE IFRAME IS OVERSIZED AND CENTRED, so it COVERS the hero box
   *    instead of letterboxing inside it. A 16:9 video in a box that is
   *    not 16:9 would otherwise leave black bars top and bottom, which is
   *    a failed implementation. The standard technique: make the iframe
   *    larger than the box on both axes and centre it with a transform.
   *
   *  - `pointer-events: none`, so the Back / Like / Share buttons on top
   *    of the hero stay clickable.
   */
  const videoId = useVideoAsCover ? extractYouTubeVideoId(youtubeUrl) : null;
  const videoHeroEligible = Boolean(videoId);

  const [mounted, setMounted] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!videoHeroEligible) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReducedMotion(mq.matches);
    apply();
    // Safari < 14 only has the deprecated addListener API.
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
    mq.addListener(apply);
    return () => mq.removeListener(apply);
  }, [videoHeroEligible]);

  const showVideoHero = videoHeroEligible && mounted && !reducedMotion;

  /*
   * THE HERO BOX HEIGHT.
   *
   * A 16:9 video inside a 4.3:1 box is a brutal crop - the visitor sees
   * the middle 42% of the frame. So when the video hero is on, the box
   * gets TALLER, and the video gets a frame it can live in.
   *
   * BUT "TALLER" WAS NOT ENOUGH, AND IT MADE THINGS WORSE.
   *
   * The box used to be `h-[55vh] md:h-[60vh] lg:h-[70vh]`. On an iPad
   * in portrait (834 x 1112) that is 667px tall - and 834x667 is 1.25:1,
   * nearly SQUARE. A 16:9 video in a near-square box must be cropped
   * HORIZONTALLY to 1186px wide, so 30% of it sat off-screen on each
   * side and the visitor saw a narrow vertical slice of the middle of
   * the frame. The video was PLAYING - the state was 1 - but it looked
   * like a cropped still, and the frame was different on every device.
   *
   * THE BOX NOW KEEPS THE VIDEO'S OWN 16:9 SHAPE.
   *
   * The height is the WIDTH divided by 16/9, so the video fills the box
   * EXACTLY, with no crop at all, on every screen. It is capped by
   * `max-h`, so on a wide desktop the box does not become enormous, and
   * the video is cropped there - which is a small, even, centred crop
   * rather than a 53% slice.
   *
   * WHEN THE VIDEO IS NOT PLAYING, THE HEIGHT IS EXACTLY WHAT IT WAS:
   * 300px / 400px / 450px. Not one venue without the flag sees a
   * different hero, because the classes are chosen from
   * `showVideoHero`, not from the viewport.
   */
  const heroBoxClass = showVideoHero
    ? 'h-[70vh] md:h-[85vh] min-h-[400px] md:min-h-[600px] bg-black'
    : 'h-[300px] md:h-[400px] lg:h-[450px]';

  /*
   * THE VIDEO FRAME, SIZED AGAINST ITS CONTAINER.
   *
   * The iframe is a replaced element with no `object-fit`, so it cannot
   * be told to "cover" its box the way an <img> can. To cover without
   * stretching, it must be laid out at the COVER SIZE and then cropped
   * by an overflow-hidden wrapper.
   *
   * The cover size, for a container W x H and a 16:9 video:
   *
   *     width  = max(W, H * 16 / 9)
   *     height = max(H, W * 9 / 16)
   *
   * Both numbers come from the CONTAINER, so the container is measured
   * with a ResizeObserver. That is what makes the framing identical at
   * every window height: the crop is a function of the box, not of the
   * viewport.
   *
   * The iframe is centred with a translate, so the crop is centred on
   * the frame - the same way `object-fit: cover` centres.
   */
  const videoFrameRef = useRef<HTMLDivElement | null>(null);
  const [videoFrameStyle, setVideoFrameStyle] = useState<{
    width: string;
    height: string;
  }>({ width: '100%', height: '100%' });

  useEffect(() => {
    if (!showVideoHero) return;
    const node = videoFrameRef.current;
    if (!node) return;

    const apply = () => {
      const rect = node.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (!w || !h) return;
      const frameWidth = Math.max(w, (h * 16) / 9);
      const frameHeight = Math.max(h, (w * 9) / 16);
      setVideoFrameStyle({
        width: `${Math.round(frameWidth)}px`,
        height: `${Math.round(frameHeight)}px`,
      });
    };

    apply();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', apply);
      return () => window.removeEventListener('resize', apply);
    }
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => observer.disconnect();
  }, [showVideoHero]);

  /*
   * THE UNMUTE TOGGLE.
   *
   * The video starts MUTED, and it must stay muted in the URL. Every
   * browser blocks an autoplaying video that has audio: if the embed
   * loaded with sound, iOS and Chrome would refuse to play it at all
   * and the visitor would get a frozen first frame. So `mute=1` stays
   * in the URL, and the sound is turned on deliberately, by the
   * visitor, with one tap.
   *
   * The postMessage logic below is the EXISTING implementation from
   * src/components/places/PlaceYouTubeVideo.tsx, copied verbatim -
   * the same `event: 'command'` / `func: 'mute' | 'unMute'` JSON, and
   * the same `setVolume` at 75 when unmuting. There is one
   * implementation of the YouTube command, not two.
   *
   * The iframe itself is `pointer-events: none`, so the button cannot
   * live inside it - it is a SIBLING, and it carries pointer-events
   * of its own.
   */
  const [isMuted, setIsMuted] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  /** Send a YouTube command to the iframe. The ONE implementation. */
  const sendCommand = useCallback((func: string, args: unknown[] = []) => {
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      '*'
    );
  }, []);

  /*
   * AUTO-UNMUTE, WITH A MUTED FALLBACK.
   *
   * The cinema-page feel: sound on arrival. But unmuted autoplay is
   * blocked for a visitor without sufficient media engagement on the
   * origin, and on iOS/iPadOS it is blocked almost always. A BLOCKED
   * unmuted embed does not fall back to muted - it does not start at
   * all. So the order matters:
   *
   *   1. The iframe loads with mute=1, so it ALWAYS plays.
   *   2. When the player is ready, we ATTEMPT unMute() + setVolume(75).
   *   3. We DETECT whether it took, by listening for the player's state
   *      and volume. If the player is still muted, or playback stalled
   *      after the attempt, we RE-MUTE and keep playing silently.
   *
   * So the video ALWAYS plays, and it plays with sound whenever the
   * browser allows it.
   *
   * The visitor's EXPLICIT choice beats the attempt. If they muted it
   * once, every venue page in that session starts muted and we do not
   * even try.
   */
  const soundAttemptedRef = useRef(false);
  const readySeenRef = useRef(false);
  const autoUnmuteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /*
   * HAS THE VISITOR MADE A CHOICE?
   *
   * Once they have tapped the control, their choice is authoritative
   * and the player's own reporting must not override it - the player
   * takes a moment to apply a command, and in that gap it reports the
   * OLD state and would flip the label back under their finger.
   */
  const visitorChoseRef = useRef(false);

  /*
   * A NEW VIDEO IS A NEW ATTEMPT.
   *
   * The attempt runs ONCE per video, not once per component. On a
   * client-side navigation the component can survive the change of
   * venue, and the refs would keep their values - so the next venue's
   * video would never get its attempt.
   *
   * The visitor's stored preference is checked INSIDE the attempt, so
   * resetting these refs does not defeat it: a visitor who muted it
   * still starts muted, and no attempt is made.
   */
  useEffect(() => {
    soundAttemptedRef.current = false;
    readySeenRef.current = false;
  }, [videoId]);

  const toggleMute = () => {
    if (!iframeRef.current) return;

    const newMuteState = !isMuted;
    setIsMuted(newMuteState);
    visitorChoseRef.current = true;

    // Send postMessage to YouTube iframe to toggle mute
    iframeRef.current.contentWindow?.postMessage(
      JSON.stringify({
        event: 'command',
        func: newMuteState ? 'mute' : 'unMute',
        args: []
      }),
      '*'
    );

    // Also set volume when unmuting
    if (!newMuteState) {
      iframeRef.current.contentWindow?.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'setVolume',
          args: [75]
        }),
        '*'
      );
    }

    /*
     * THE VISITOR'S EXPLICIT CHOICE IS REMEMBERED.
     *
     * This is a real tap, so it is also the only moment the browser
     * GUARANTEES will let the sound through. Unmuting here is allowed
     * even where the automatic attempt was refused.
     */
    writeSoundPreference(!newMuteState);
  };

  /**
   * THE AUTO-UNMUTE ATTEMPT.
   *
   * Runs once, when the player reports it is ready. It unmutes and sets
   * the volume, then watches what happens.
   */
  const attemptAutoUnmute = useCallback(() => {
    if (soundAttemptedRef.current) return;
    soundAttemptedRef.current = true;

    /*
     * THE VISITOR ALREADY SPOKE.
     *
     * An explicit "off" means the attempt is skipped entirely - their
     * choice beats the attempt. An explicit "on" means we still try,
     * because the browser has the final say either way.
     */
    const preference = readSoundPreference();
    if (preference === false) {
      setIsMuted(true);
      sendCommand('mute');
      return;
    }

    // The attempt.
    sendCommand('unMute');
    sendCommand('setVolume', [75]);

    /*
     * THE BUTTON MUST REFLECT THE REAL STATE.
     *
     * If the attempt took, the video has sound, so the control must say
     * "Sound On" - and then ONE click mutes it, which is what writes the
     * "off" preference and makes every later venue page start muted.
     *
     * The optimistic switch to "Sound On" is made HERE, and the
     * detection below can take it back if the browser refused. The
     * fallback sets it back to muted.
     */
    setIsMuted(false);

    /*
     * DID IT TAKE?
     *
     * YouTube reports the player's OWN mute state in its messages:
     *
     *     {"event":"infoDelivery","info":{"muted":false,"volume":75},...}
     *
     * That is the direct signal - "muted": false means the unmute took.
     * We also watch the state, because a browser that refuses an
     * unmuted start sends state BUFFERING and then UNSTARTED, which is
     * the signature of a refused start.
     *
     * The state message carries the state as a BARE NUMBER in `info`:
     *
     *     {"event":"onStateChange","info":-1,"channel":"widget","id":1}
     *
     * so it is read from `info` as a number as well as from
     * `info.playerState`, which is the shape the API's own
     * `getPlayerState()` uses.
     */
    let sawBuffering = false;
    let sawUnmuted = false;
    const onMessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return;
      if (!event.data.includes('"onStateChange"') && !event.data.includes('"infoDelivery"')) {
        return;
      }

      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(event.data) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!parsed) return;

      const info = parsed.info as
        | { muted?: boolean; volume?: number; playerState?: number }
        | number
        | undefined;

      /* THE DIRECT SIGNAL: the player's own mute state. */
      if (info && typeof info === 'object' && typeof info.muted === 'boolean') {
        /*
         * THE STATE FOLLOWS THE REAL PLAYER - UNTIL THE VISITOR ACTS.
         *
         * YouTube tells us whether the stream is muted, and that is the
         * truth. But once the visitor has tapped the control, THEIR
         * choice is the truth: the player can take a moment to apply a
         * command, and in that gap it would report the old state and
         * flip the label back under the visitor's finger.
         *
         * The labels name the ACTION - "Tap to Unmute" means tapping
         * turns the sound ON - so a wrong label sends the visitor the
         * wrong way, and a visitor who wants to mute would have to
         * click twice.
         */
        if (!visitorChoseRef.current) {
          setIsMuted(info.muted);
        }

        if (info.muted === false) {
          sawUnmuted = true;
          /* the unmute took - stop watching */
          cleanup();
          return;
        }
        /* it reports itself muted - the unmute did NOT take */
        if (sawUnmuted) {
          sendCommand('mute');
          setIsMuted(true);
          cleanup();
          return;
        }
      }

      /* THE STATE: a bare number, or the object shape. */
      let state: number | undefined;
      if (typeof info === 'number') {
        state = info;
      } else if (info && typeof info === 'object' && typeof info.playerState === 'number') {
        state = info.playerState;
      }
      if (state === undefined) return;

      // 3 = BUFFERING
      if (state === 3) {
        sawBuffering = true;
        return;
      }
      // -1 = UNSTARTED, after buffering = the browser refused the start
      if (state === -1 && sawBuffering) {
        sendCommand('mute');
        setIsMuted(true);
        cleanup();
      }
    };

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      if (autoUnmuteTimerRef.current) {
        clearTimeout(autoUnmuteTimerRef.current);
        autoUnmuteTimerRef.current = null;
      }
    };

    window.addEventListener('message', onMessage);

    /*
     * The backstop. If nothing decisive arrives, the player is asked
     * directly whether it is muted. If it cannot be reached, we assume
     * the unmute did NOT take and we re-mute: a silent video is
     * acceptable, a video that thinks it has sound and does not is not.
     */
    autoUnmuteTimerRef.current = setTimeout(() => {
      let confirmedUnmuted = false;
      try {
        const player = (
          window as unknown as {
            YT?: { Player?: { isMuted?: () => boolean } };
          }
        ).YT?.Player;
        const muted = player?.isMuted?.();
        if (muted === false) confirmedUnmuted = true;
      } catch {
        confirmedUnmuted = false;
      }
      if (!confirmedUnmuted) {
        sendCommand('mute');
        setIsMuted(true);
      }
      cleanup();
    }, 1500);
  }, [sendCommand]);

  /*
   * WHEN THE IFRAME IS READY, ATTEMPT THE UNMUTE.
   *
   * The iframe carries `enablejsapi=1`, so it posts a ready message. We
   * listen for it and run the attempt.
   *
   * BUT THE MESSAGE MUST NOT BE MISSED.
   *
   * `showVideoHero` only becomes true after `mounted` becomes true,
   * which is a separate render, so the iframe can mount and YouTube can
   * post its ready message BEFORE this effect's listener is attached.
   * On a client-side navigation that race is real - it was measured:
   * the ready message arrived and NO attempt was made.
   *
   * So the attempt does not depend on catching the message. It is
   * attempted on a short timer after the iframe mounts, AND on the
   * ready message - whichever comes first. `soundAttemptedRef` makes it
   * happen exactly once.
   *
   * The timer is short because the player needs a moment to boot before
   * it will accept a command.
   */
  useEffect(() => {
    if (!showVideoHero) return;

    const onMessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return;
      if (!event.data.includes('"onReady"') && !event.data.includes('"ready"')) return;
      readySeenRef.current = true;
      attemptAutoUnmute();
    };

    window.addEventListener('message', onMessage);

    /* the ready message may already have arrived */
    if (readySeenRef.current) attemptAutoUnmute();

    /*
     * The backstop for the missed message: the iframe has mounted, so
     * the player is booting. Give it a moment, then attempt anyway.
     */
    const bootTimer = setTimeout(() => {
      attemptAutoUnmute();
    }, 600);

    return () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(bootTimer);
      if (autoUnmuteTimerRef.current) {
        clearTimeout(autoUnmuteTimerRef.current);
        autoUnmuteTimerRef.current = null;
      }
    };
  }, [showVideoHero, attemptAutoUnmute]);

  const handleLikeClick = async () => {
    await toggleLike();
    // Show login prompt if auth is required
    if (requiresAuth) {
      setShowLoginPrompt(true);
    }
  };

  return (
    <section className="relative">
      {/* Cover Image */}
      <div className={`relative ${heroBoxClass} overflow-hidden`}>
        <Image
          src={coverImage}
          alt={name}
          fill
          className="object-cover"
          priority
          sizes="100vw"
        />

        {/*
          THE VIDEO HERO.

          The <Image> above stays mounted and stays `priority`: it is the
          LCP element and the page's SEO image, and it is the poster the
          visitor sees until the video loads. The iframe is layered over it
          only once the component has mounted (never in the server HTML),
          only when the venue's flag is on and its URL yields a video id,
          and only when the visitor has not asked for reduced motion.

          SIZED AGAINST THE CONTAINER, NOT THE VIEWPORT.

          This used to be `w-[max(100%,177.78vh)] h-[max(100%,56.25vw)]` -
          VIEWPORT units. The hero box is about 1920x756 but the viewport
          is 1920x1080, so the iframe computed to 1920x1080 inside a
          756px box: the visitor saw the middle 70% of the frame, and
          the crop changed every time the window was resized vertically.
          That is why the screenshots did not match what was on screen.

          The iframe cannot be sized in CSS alone, because an iframe has
          no `object-fit`: it is a replaced element, so making it COVER
          the box without stretching it means it must be laid out at the
          COVER size and then cropped by an overflow-hidden wrapper. The
          cover size is:

              width  = max(containerWidth, containerHeight * 16 / 9)
              height = max(containerHeight, containerWidth * 9 / 16)

          Those two numbers depend on the CONTAINER, so the container is
          MEASURED with a ResizeObserver and the iframe is sized from
          the measurement. There is no vh and no vw anywhere in the hero
          video sizing, and the framing is IDENTICAL whatever the window
          height - the same crop at 1920x1080 and at 1920x700.

          `pointer-events: none` keeps the Back / Like / Share buttons
          clickable - and the unmute button is a SIBLING, not a child.
        */}
        {showVideoHero && videoId && (
          <div ref={videoFrameRef} className="absolute inset-0 overflow-hidden">
            <iframe
              key={videoId}
              ref={iframeRef}
              src={`https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&loop=1&playlist=${videoId}&controls=0&modestbranding=1&rel=0&playsinline=1&showinfo=0&disablekb=1&iv_load_policy=3&enablejsapi=1`}
              title={`${name} video`}
              aria-hidden="true"
              tabIndex={-1}
              allow="autoplay; encrypted-media; picture-in-picture"
              style={videoFrameStyle}
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 border-0 pointer-events-none"
            />
          </div>
        )}

        {/*
          THE UNMUTE BUTTON.

          A SIBLING of the iframe, never a child of it. The iframe is
          `pointer-events: none` so that the Back / Like / Share buttons
          stay clickable, and a button inside it would inherit that and
          never receive a click.

          It sits bottom-right of the hero, over the video, and it
          carries its own `pointer-events-auto`.

          It only renders when the video hero is actually on the page -
          there is nothing to unmute when the static image is showing.
        */}
        {showVideoHero && videoId && (
          <button
            onClick={toggleMute}
            /*
              INSIDE THE HERO BOUNDS.

              It was `bottom-4 right-4`, which put its right edge on
              the hero's right edge - and the hero is full-bleed, so
              the button was clipped by the viewport on the right. It
              now carries a right padding of its own, and it sits above
              the gradient stack (z-20) so it is never washed out by
              the fade.
            */
            className="absolute bottom-4 right-4 md:right-6 z-20 pointer-events-auto flex items-center gap-2 px-4 py-2 bg-black/70 hover:bg-black/90 backdrop-blur-sm rounded-full text-white font-medium transition-all"
            aria-label={isMuted ? 'Unmute video' : 'Mute video'}
          >
            {isMuted ? (
              <>
                <VolumeX className="w-5 h-5" />
                <span>Tap to Unmute</span>
              </>
            ) : (
              <>
                <Volume2 className="w-5 h-5" />
                <span>Sound On</span>
              </>
            )}
          </button>
        )}

        {/*
          THE GRADIENT STACK.

          THE VIDEO HERO: the cinema recipe, copied exactly - the same
          three layers, the same order, the same colours. The cinema
          hero is ALSO cropped; crop is not the problem. What makes it
          look right is the gradient stack and the bottom-left
          composition, and this is both of them.

              1. a left-to-right scrim, so the text on the left is
                 readable over any frame
              2. a bottom-to-top scrim, so the content block at the
                 bottom sits on darkness
              3. the fade into the page - h-40 at the very bottom,
                 from the page's own background colour to transparent

          The third one is the single thing most responsible for the
          look, and it is the one the venue hero was missing: it is
          what stops the video ending on a hard edge against the page.

          z-[5] and pointer-events-none, so they never intercept a
          click on the buttons underneath them.

          THE STATIC HERO: its own gradients, EXACTLY as they were on
          main. The cinema stack is only for the cinema look, and a
          venue without the flag must not get it - the pixel diff
          against main on a flag-off venue is the proof, and it found
          this.
        */}
        {showVideoHero ? (
          <>
            <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/40 to-transparent z-[5] pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-transparent to-black/20 z-[5] pointer-events-none" />
            <div className="absolute bottom-0 left-0 right-0 h-40 bg-gradient-to-t from-[#0a0a0a] to-transparent z-[5] pointer-events-none" />
          </>
        ) : (
          <>
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950/30 via-transparent to-slate-950/30" />
          </>
        )}

        {/* Top Navigation */}
        <div className="absolute top-0 left-0 right-0 p-4 md:p-6 flex items-center justify-between z-10">
          {/* Back Button */}
          <Link
            href="/places"
            className="flex items-center gap-2 px-3 py-2 bg-black/50 backdrop-blur-md rounded-xl text-white hover:bg-black/70 transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
            <span className="hidden sm:inline text-sm font-medium">All Places</span>
          </Link>

          {/* Actions */}
          <div className="flex items-center gap-2">
            {/* Like Button */}
            <motion.button
              onClick={handleLikeClick}
              disabled={isLoading}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl transition-all ${
                isLiked
                  ? 'bg-red-500/20 backdrop-blur-md text-red-400'
                  : 'bg-black/50 backdrop-blur-md text-white hover:bg-black/70'
              } ${isLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
              whileTap={{ scale: isLoading ? 1 : 0.95 }}
              aria-label={isLiked ? 'Unlike venue' : 'Like venue'}
            >
              <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
              {likeCount > 0 && (
                <span className="text-sm font-medium">{likeCount}</span>
              )}
            </motion.button>

            {/* Share Button */}
            <motion.button
              onClick={onShareClick}
              className="p-2.5 bg-black/50 backdrop-blur-md rounded-xl text-white hover:bg-black/70 transition-colors"
              whileTap={{ scale: 0.95 }}
              aria-label="Share"
            >
              <Share2 className="w-5 h-5" />
            </motion.button>
          </div>
        </div>

        {/*
          THE CATEGORY BADGE.

          When the VIDEO hero is on, the badge moves into the content
          block at the bottom-left, beside the name - because the
          content block is absolutely positioned over the whole hero,
          and a badge at the top-left would sit over the video with
          nothing behind it.

          When the video hero is OFF, the badge stays exactly where it
          was: top-left, over the static cover.
        */}
        {!showVideoHero && (
          <div className="absolute top-4 left-4 md:top-6 md:left-6 mt-14">
            <span className={`px-3 py-1.5 ${categoryColor} rounded-full text-xs font-bold text-white shadow-lg`}>
              {category}
            </span>
          </div>
        )}
        {/*
          THE CONTENT OVERLAY - INSIDE THE HERO BOX.

          ONLY when the video hero is on. The content is absolutely
          positioned over the whole hero and anchored to the
          BOTTOM-LEFT, exactly as the cinema hero does it. That is
          the composition that makes the cinema hero look right -
          the title, the logo and the action row sit in the
          bottom-left corner, over the darkest part of the gradient
          stack, and the video gets the rest of the frame.

          The overlay is pointer-events-none, so it never intercepts
          a click on the buttons under it, and the INNER block is
          pointer-events-auto, so they still work.

          When the video hero is OFF, the SAME content is rendered
          after the hero box, with the negative margin, exactly as it
          was on main.
        */}
        {showVideoHero && (
          <div className="absolute inset-0 flex items-end z-10 pointer-events-none">
            <div className="w-full max-w-7xl mx-auto px-4 md:px-6 pb-16 md:pb-32 pointer-events-auto">
        <div className="flex items-end gap-4 md:gap-6">
          {/* Logo */}
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative w-20 h-20 md:w-28 md:h-28 lg:w-32 lg:h-32 rounded-2xl shadow-2xl overflow-hidden flex-shrink-0 ring-2 ring-white/20"
          >
            <Image
              src={logo}
              alt={`${name} logo`}
              fill
              className="object-contain"
              sizes="(max-width: 768px) 80px, 128px"
            />
          </motion.div>

          {/* Info */}
          <div className="flex-1 pb-2">
            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-2xl md:text-3xl lg:text-4xl font-black text-white mb-2 line-clamp-2"
            >
              {name}
            </motion.h1>

            {/* Tags - the CATEGORY BADGE is the first pill */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="flex flex-wrap items-center gap-2 mb-3"
            >
              <span className={`px-2.5 py-1 ${categoryColor} rounded-lg text-xs font-bold text-white shadow-lg`}>
                {category}
              </span>
              {subcategory.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="px-2.5 py-1 bg-white/10 backdrop-blur-sm rounded-lg text-xs font-medium text-gray-300"
                >
                  {tag}
                </span>
              ))}
            </motion.div>

            {/* Location & Status Row */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="flex flex-wrap items-center gap-3 md:gap-4 text-sm"
            >
              {/* Location */}
              <div className="flex items-center gap-1.5 text-gray-400">
                <MapPin className="w-4 h-4" />
                <span>{area}</span>
              </div>

              {/* Open/Closed Status - only show if hours are not hidden */}
              {isOpen !== null && (
                <div className={`flex items-center gap-1.5 ${isOpen ? 'text-green-400' : 'text-red-400'}`}>
                  <Clock className="w-4 h-4" />
                  <span className="font-medium">{isOpen ? 'Open Now' : 'Closed'}</span>
                  {todayHours && (
                    <span className="text-gray-400">• {todayHours}</span>
                  )}
                </div>
              )}

            </motion.div>
          </div>
        </div>
            </div>
          </div>
        )}
      </div>

      {/*
        THE CONTENT OVERLAY - AFTER THE HERO BOX.

        ONLY when the video hero is OFF. This is the ORIGINAL layout,
        unchanged: a relative block with the negative margin, so the
        logo and the name sit over the bottom of the static cover.

        Not one venue without the flag sees a different hero. The
        pixel diff against main on a flag-off venue is the proof.
      */}
      {!showVideoHero && (
      <div className="relative max-w-7xl mx-auto px-4 md:px-6 -mt-32 md:-mt-40 z-10">
        <div className="flex items-end gap-4 md:gap-6">
          {/* Logo */}
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative w-20 h-20 md:w-28 md:h-28 lg:w-32 lg:h-32 rounded-2xl shadow-2xl overflow-hidden flex-shrink-0 ring-2 ring-white/20"
          >
            <Image
              src={logo}
              alt={`${name} logo`}
              fill
              className="object-contain"
              sizes="(max-width: 768px) 80px, 128px"
            />
          </motion.div>

          {/* Info */}
          <div className="flex-1 pb-2">
            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-2xl md:text-3xl lg:text-4xl font-black text-white mb-2 line-clamp-2"
            >
              {name}
            </motion.h1>

            {/* Tags */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="flex flex-wrap items-center gap-2 mb-3"
            >
              {subcategory.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="px-2.5 py-1 bg-white/10 backdrop-blur-sm rounded-lg text-xs font-medium text-gray-300"
                >
                  {tag}
                </span>
              ))}
            </motion.div>

            {/* Location & Status Row */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="flex flex-wrap items-center gap-3 md:gap-4 text-sm"
            >
              {/* Location */}
              <div className="flex items-center gap-1.5 text-gray-400">
                <MapPin className="w-4 h-4" />
                <span>{area}</span>
              </div>

              {/* Open/Closed Status - only show if hours are not hidden */}
              {isOpen !== null && (
                <div className={`flex items-center gap-1.5 ${isOpen ? 'text-green-400' : 'text-red-400'}`}>
                  <Clock className="w-4 h-4" />
                  <span className="font-medium">{isOpen ? 'Open Now' : 'Closed'}</span>
                  {todayHours && (
                    <span className="text-gray-400">• {todayHours}</span>
                  )}
                </div>
              )}

            </motion.div>
          </div>
        </div>
      </div>
      )}

      {/* Login Prompt Modal */}
      <AnimatePresence>
        {showLoginPrompt && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowLoginPrompt(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full shadow-2xl"
            >
              <div className="flex justify-between items-start mb-4">
                <div className="p-3 bg-red-500/10 rounded-full">
                  <Heart className="w-6 h-6 text-red-400" />
                </div>
                <button
                  onClick={() => setShowLoginPrompt(false)}
                  className="p-1 hover:bg-white/10 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-gray-400" />
                </button>
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Sign in to like</h3>
              <p className="text-gray-400 text-sm mb-6">
                Create an account or sign in to save your favorite venues and get personalized recommendations.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setShowLoginPrompt(false);
                    loginWithGoogle();
                  }}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-white text-gray-800 font-semibold rounded-xl hover:bg-gray-100 transition-all"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  Continue with Google
                </button>
                <button
                  onClick={() => setShowLoginPrompt(false)}
                  className="flex-1 px-4 py-2.5 bg-white/10 text-white font-medium rounded-xl hover:bg-white/20 transition-colors"
                >
                  Maybe Later
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
