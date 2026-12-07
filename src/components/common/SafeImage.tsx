'use client';

/**
 * <SafeImage> — the ONE way an image is rendered on this site.
 *
 * Shareef's rule (3 Dec 2026): an event must never render as an empty dark
 * rectangle, and never as raw alt text. The Bahrain Calendar events shipped
 * with both: on /events every card was an empty dark box (the component
 * rendered NO image element at all when src was empty), and on the homepage
 * "Happening Now" the same event showed its raw alt text.
 *
 * Behaviour:
 *   - src is null / empty   -> branded placeholder
 *   - src 404s or fails    -> branded placeholder (onError)
 *   - otherwise             -> the real image
 *
 * The placeholder is absolutely positioned inside the SAME box the image would
 * have occupied, so the grid never jumps and the aspect ratio never changes.
 *
 * It also normalises a TMDB-relative path (`/abc.jpg` -> the TMDB CDN), and
 * only hands a URL to the Next.js optimiser for a host that is configured for
 * it — next/image THROWS at render time on an unconfigured host, and a throw
 * during render takes the whole page down.
 *
 * Usage:
 *   <SafeImage src={e.image} alt={e.title} title={e.title} fill />
 *   <SafeImage src={e.image} alt={e.title} title={e.title}
 *               width={300} height={450} className="w-full h-[280px]" />
 */
import Image from 'next/image';
import { useState } from 'react';

export interface SafeImageProps {
  /** Absolute URL, TMDB-relative path, or null/''. */
  src?: string | null;
  /** Accessible name for the image. */
  alt: string;
  /** The item title — printed on the branded placeholder. */
  title?: string;
  /** Fill the (positioned) parent box. */
  fill?: boolean;
  /** Explicit dimensions for the non-fill mode. */
  width?: number;
  height?: number;
  /** Classes for the wrapper box (non-fill mode) — set the size here. */
  className?: string;
  /** Classes for the <img> itself. */
  imageClassName?: string;
  /** Classes for the placeholder (e.g. a different type scale for a backdrop). */
  placeholderClassName?: string;
  sizes?: string;
  /**
   * Force the raw origin URL (no Next.js optimisation). Only needed for a
   * host that is deliberately excluded from the optimiser.
   */
  unoptimized?: boolean;
  priority?: boolean;
  /** Test id on the placeholder. Movie posters keep their historic id. */
  placeholderTestId?: string;
  /**
   * A custom placeholder, rendered instead of the default "BN" tile when
   * there is no image.
   *
   * The default tile is deliberately plain: it is site-wide, and a
   * listing that cannot be judged without a photograph should not carry
   * a strong design. A surface that KNOWS what it is showing - an
   * event, with a category - can pass a designed fallback instead.
   */
  placeholder?: React.ReactNode;
  /** next/image loading hint. */
  loading?: 'lazy' | 'eager';
  /** next/image quality. */
  quality?: number;
  /** Inline styles for the <img> element. */
  style?: React.CSSProperties;
}

/**
 * Hosts the Next.js image optimiser is allowed to fetch.
 *
 * This list MUST stay in step with `images.remotePatterns` in next.config.ts.
 * next/image THROWS at render time when it is handed a host it has not been
 * configured for — and a throw during render takes the whole page down, so an
 * image from an unknown host would break the page rather than just the
 * picture.
 *
 * A host that is not on this list is served UNOPTIMIZED (the raw origin URL)
 * instead: a full-resolution image is a smaller problem than a blank page.
 */
const OPTIMIZABLE_HOSTS = new Set([
  'image.tmdb.org',
  'assets.voxcinemas.com',
  'bhr.voxcinemas.com',
  'bahrain.cineco.net',
  // Bahrain Tourism & Exhibitions Board — the Bahrain Calendar artwork.
  'tourismbh.com',
  // Platinumlist event artwork.
  'cdn.platinumlist.net',
]);

/** Is this URL a host the optimiser is configured for? */
export function canOptimize(src: string): boolean {
  try {
    return OPTIMIZABLE_HOSTS.has(new URL(src).hostname);
  } catch {
    return false;
  }
}

/** A TMDB-relative path becomes a real CDN URL. */
export function normalizePosterSrc(src?: string | null): string {
  if (!src) return '';
  const s = src.trim();
  if (!s) return '';
  if (s.startsWith('http://') || s.startsWith('https://')) return s;
  if (s.startsWith('//')) return `https:${s}`;
  if (s.startsWith('/')) return `https://image.tmdb.org/t/p/w500${s}`;
  return s;
}

export default function SafeImage({
  src,
  alt,
  title,
  fill = false,
  width,
  height,
  className = '',
  imageClassName = '',
  placeholderClassName = '',
  sizes = '(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw',
  unoptimized = false,
  priority = false,
  placeholderTestId = 'safe-image-placeholder',
  placeholder,
  loading,
  quality,
  style,
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  const resolved = normalizePosterSrc(src);
  const showPlaceholder = !resolved || failed;
  // Only hand the URL to the optimiser for a host it is configured for;
  // anything else is served raw rather than risking a render-time throw.
  const optimize = !unoptimized && canOptimize(resolved);

  // A custom placeholder replaces the default tile entirely.
  const placeholderNode = placeholder ? (
    placeholder
  ) : (
    <div
      data-testid={placeholderTestId}
      className={`absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 px-3 text-center ${placeholderClassName}`}
    >
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-yellow-500 to-amber-600 text-sm font-black text-slate-950"
      >
        BN
      </span>
      {title ? (
        <span className="line-clamp-3 text-xs font-semibold leading-snug text-slate-200">
          {title}
        </span>
      ) : (
        <span className="text-xs font-semibold text-slate-300">Coming soon</span>
      )}
      <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-slate-500">
        Bahrain Nights
      </span>
    </div>
  );

  if (!fill) {
    return (
      <div
        className={`relative overflow-hidden ${className}`}
        // The inline size is only a fallback: when the caller supplies classes
        // (e.g. "w-full h-[280px] md:h-[450px]") they must win, or the box is
        // pinned to the intrinsic pixel size and the grid stops being fluid.
        style={!className && width && height ? { width, height } : undefined}
      >
        {showPlaceholder ? (
          placeholderNode
        ) : (
          <Image
            src={resolved}
            alt={alt}
            fill
            className={imageClassName}
            sizes={sizes}
            unoptimized={!optimize}
            priority={priority}
            loading={loading}
            quality={quality}
            style={style}
            onError={() => setFailed(true)}
          />
        )}
      </div>
    );
  }

  return showPlaceholder ? (
    placeholderNode
  ) : (
    <Image
      src={resolved}
      alt={alt}
      fill
      className={imageClassName}
      sizes={sizes}
      unoptimized={!optimize}
      priority={priority}
      loading={loading}
      quality={quality}
      style={style}
      onError={() => setFailed(true)}
    />
  );
}
