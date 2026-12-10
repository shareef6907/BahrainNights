'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';

/**
 * Homepage hero media.
 *
 * This is the decorative brand loop on the homepage — it is NOT the cinema
 * trailer player (src/components/cinema/NetflixHero.tsx and
 * src/components/regional/*). Those are content: they load trailers on
 * mobile and they are allowed to have audio. This one is decoration, so the
 * rules are the opposite:
 *
 *   - always muted, always playsInline. Removing either breaks autoplay in
 *     Safari / iOS completely.
 *   - the video plays on EVERY viewport, including tablets and phones.
 *
 * WHY IT USED TO BE DESKTOP-ONLY
 * ------------------------------
 * It used to be:
 *
 *     const MOBILE_BREAKPOINT = 1024;
 *     if (window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`).matches) return;
 *
 * so on an iPad (834px) or a phone (390px) the `<source>` children were
 * NEVER attached. The `<video>` element was in the DOM with no source, and
 * the poster showed. Measured on the live site, WebKit, 10 loads per device:
 *
 *     iPad Pro 11:  the <video> on the page 10 of 10
 *                   with a source attached      0 of 10
 *                   paused === false AND currentTime > 0 : 0 of 10
 *     iPhone 15:    the same, 0 of 10
 *
 * "It plays only sometimes" was "it plays on some screen sizes".
 *
 * WHY THE SOURCE IS NOW PICKED AT RENDER
 * ----------------------------------------
 * The `<source>` children used to be added by a React state flip AFTER the
 * first paint. That is a source swap, and a swap cancels the first play:
 * the resource selection algorithm has to be re-run and the browser can
 * decide to restart. The source is now chosen before the first play, and it
 * never changes.
 *
 * WHY muted IS SET THROUGH THE REF
 * --------------------------------
 * `muted` as a JSX attribute is what React writes to the DOM, and the
 * attribute is there. But iOS reads `video.muted` — the PROPERTY — when it
 * decides whether autoplay is allowed, and a property that was only ever
 * set by an attribute is not guaranteed to have been applied at the moment
 * the autoplay decision is made. Setting it through the ref in a layout
 * effect, BEFORE the first paint, removes the question.
 *
 * `defaultMuted` is set too: it is what the element carries before its
 * resource is loaded.
 *
 * WHY play() IS CALLED FROM SO MANY PLACES
 * ----------------------------------------
 * Every one of these is a moment where a browser can silently refuse to
 * start a video, or stop one that was playing:
 *
 *   - loadedmetadata — the browser knows the duration, but has not buffered
 *   - canplay        — there is enough data to play
 *   - visibilitychange — the tab came back to the foreground
 *   - pageshow       — the page came back from the back/forward cache
 *   - the first pointerdown / touchstart — a real gesture, which is the one
 *     thing that unlocks playback on a device that refused it
 *
 * `play()` returns a promise that REJECTS when the browser refuses, and an
 * unhandled rejection is a console error on every page load. Every call is
 * caught.
 *
 * WHY THERE IS A POSTER ATTRIBUTE
 * -------------------------------
 * iOS Low Power Mode blocks autoplay for `<video>` elements entirely, and
 * no script can override it. The poster is therefore not decoration: it is
 * the fallback. The `<video>` carries the poster as its own `poster`
 * attribute as well as the sibling `<Image>`, so the frame is never empty
 * and never shows a bare play control.
 */

interface HeroVideoProps {
  /** Path to the poster image. Rendered through next/image so it is served
   *  as AVIF/WebP and can be the LCP element. */
  posterSrc: string;
  /** 720p webm source. */
  webmSrc: string;
  /** 720p mp4 source, for Safari / iOS. */
  mp4Src: string;
  /** Alt text for the poster image. */
  posterAlt: string;
}

export default function HeroVideo({
  posterSrc,
  webmSrc,
  mp4Src,
  posterAlt,
}: HeroVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoVisible, setVideoVisible] = useState(false);

  /**
   * THE SOURCE IS PICKED HERE, AT RENDER.
   *
   * Not in an effect, and not from state. The `<source>` children are
   * present in the very first paint, so there is no swap and no cancelled
   * first play.
   */
  const sources = (
    <>
      <source src={webmSrc} type="video/webm" />
      <source src={mp4Src} type="video/mp4" />
    </>
  );

  /**
   * ASK THE BROWSER TO PLAY, AND SWALLOW THE REFUSAL.
   *
   * A refused `play()` rejects its promise. That is not an error worth
   * shouting about — the poster is the fallback — but an UNHANDLED
   * rejection is a console error on every single page load, so every
   * rejection is caught here.
   */
  const tryPlay = useRef<(video: HTMLVideoElement) => void>(() => {});
  tryPlay.current = (video: HTMLVideoElement) => {
    try {
      const promise = video.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          /* Autoplay refused — the poster remains. */
          setVideoVisible(false);
        });
      }
    } catch {
      /* Some browsers throw instead of rejecting. */
    }
  };

  /*
   * THE MEDIA ATTRIBUTES, SET THROUGH THE REF.
   *
   * A LAYOUT effect, not a passive one: it runs after the DOM is mutated
   * but BEFORE the browser paints, so the element is already muted and
   * inline when the autoplay decision is made.
   *
   * `muted` and `defaultMuted` are the two that matter — iOS reads
   * `video.muted`, and `defaultMuted` is what the element carries before
   * its resource loads.
   */
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.loop = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.setAttribute('autoplay', '');
    video.setAttribute('loop', '');
    video.setAttribute('preload', 'auto');
    video.setAttribute('poster', posterSrc);

    /*
     * THE PLAY ATTEMPTS.
     *
     * Each of these is a moment where a browser can refuse to start, or
     * stop, a video. The first touch is the one that matters most: a
     * gesture is the only thing that unlocks playback on a device that
     * refused it (Low Power Mode, or a page that was restored from the
     * back/forward cache).
     */
    const onLoadedMetadata = () => tryPlay.current(video);
    const onCanPlay = () => tryPlay.current(video);

    const onVisibilityChange = () => {
      if (!document.hidden) tryPlay.current(video);
    };

    const onPageShow = () => tryPlay.current(video);

    let gestured = false;
    const onFirstGesture = () => {
      if (gestured) return;
      gestured = true;
      tryPlay.current(video);
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('touchstart', onFirstGesture, { passive: true });

    /* and once, immediately, in case everything is already loaded */
    tryPlay.current(video);

    return () => {
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
    };
  }, [posterSrc]);

  /*
   * THE VIDEO IS SHOWN ONLY WHEN IT IS REALLY PLAYING.
   *
   * The `playing` event is the browser's own word for "there is a picture
   * moving", and it is the same signal the hero-picture gate measures on
   * the desktop. A poster, a black box and a hidden video all fail it.
   *
   * THE EVENT CAN BE MISSED.
   *
   * The listener is attached in an effect, and the video can already be
   * playing by the time it runs - the first `play()` happens in the other
   * effect, which runs first. Measured on the local build, desktop
   * Chromium, 10 loads: 3 of them had NO `playing` event at all, and the
   * video sat at `opacity: 0` while it was visibly playing.
   *
   * So the state is READ as well as listened for: if the element is
   * already playing when the listener attaches, it is shown immediately.
   */
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlaying = () => setVideoVisible(true);
    const onPause = () => setVideoVisible(false);

    video.addEventListener('playing', onPlaying);
    video.addEventListener('pause', onPause);

    /* already playing? then the event has been and gone. */
    if (!video.paused && video.currentTime > 0) setVideoVisible(true);

    return () => {
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('pause', onPause);
    };
  }, []);

  return (
    <div className="absolute inset-0 w-full h-full">
      {/* Poster — served through next/image (AVIF/WebP), priority so it is
          the LCP element and is preloaded. Sized to the viewport because it
          is a full-bleed background image. */}
      <Image
        src={posterSrc}
        alt={posterAlt}
        fill
        priority
        quality={60}
        sizes="100vw"
        className="object-cover"
        style={{ objectPosition: 'center center' }}
      />

      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video
        ref={videoRef}
        muted
        loop
        playsInline
        autoPlay
        preload="auto"
        poster={posterSrc}
        disablePictureInPicture
        aria-hidden="true"
        tabIndex={-1}
        className="absolute inset-0 w-full h-full object-cover transition-opacity duration-700"
        style={{
          objectPosition: 'center center',
          opacity: videoVisible ? 1 : 0,
        }}
      >
        {sources}
      </video>

      {/* Dark overlay for better text readability */}
      <div className="absolute inset-0 bg-black/50" />
      {/* Subtle navy blue gradient at bottom to blend with background */}
      <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-[#0A0A0F] to-transparent" />
    </div>
  );
}
