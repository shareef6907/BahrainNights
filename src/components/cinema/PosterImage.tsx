'use client';

/**
 * <PosterImage> — the ONE way a movie poster is rendered on this site.
 *
 * Shareef's rule (3 Dec 2026): a movie must never render without a poster.
 * Not a broken-image icon, not an empty grey box, not a layout jump.
 *
 * Behaviour:
 *   - src is null / empty            -> branded placeholder
 *   - src 404s or fails to decode    -> branded placeholder (onError)
 *   - otherwise                      -> the real image
 *
 * The placeholder is absolutely positioned inside the SAME box the image would
 * have occupied, so the grid never jumps and the aspect ratio never changes.
 *
 * It also normalises TMDB-relative paths (`/abc.jpg` -> the TMDB CDN), because
 * the sync stores both absolute URLs and bare TMDB paths.
 *
 * Usage:
 *   <PosterImage src={m.poster} alt={m.title} title={m.title} fill />
 *   <PosterImage src={m.poster} alt={m.title} title={m.title}
 *                width={300} height={450} className="w-full h-[280px]" />
 */
import Image from 'next/image';
import { useState } from 'react';

export interface PosterImageProps {
  /** Absolute URL, TMDB-relative path, or null/''. */
  src?: string | null;
  /** Accessible name for the image. */
  alt: string;
  /** The film title — printed on the branded placeholder. */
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
  /** Classes for the placeholder (e.g. different type scale for a backdrop). */
  placeholderClassName?: string;
  sizes?: string;
  /**
   * Force the raw origin URL (no Next.js optimisation). Only needed for a
   * host that is deliberately excluded from the optimiser.
   */
  unoptimized?: boolean;
  priority?: boolean;
}

/**
 * Hosts the Next.js image optimiser is allowed to fetch.
 *
 * This list MUST stay in step with `images.remotePatterns` in next.config.ts.
 * next/image THROWS at render time when it is handed a host it has not been
 * configured for — and a throw during render takes the whole page down, so a
 * poster from an unknown host would break the page rather than just the
 * picture.
 *
 * A host that is not on this list is served UNOPTIMIZED (the raw origin URL)
 * instead: a full-resolution poster is a smaller problem than a blank page.
 */
const OPTIMIZABLE_HOSTS = new Set([
  'image.tmdb.org',
  'assets.voxcinemas.com',
  'bhr.voxcinemas.com',
  'bahrain.cineco.net',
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

export default function PosterImage({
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
}: PosterImageProps) {
  const [failed, setFailed] = useState(false);
  const resolved = normalizePosterSrc(src);
  const showPlaceholder = !resolved || failed;
  // Only hand the URL to the optimiser for a host it is configured for;
  // anything else is served raw rather than risking a render-time throw.
  const optimize = !unoptimized && canOptimize(resolved);

  const placeholder = (
    <div
      data-testid="poster-placeholder"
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
          placeholder
        ) : (
          <Image
            src={resolved}
            alt={alt}
            fill
            className={imageClassName}
            sizes={sizes}
            unoptimized={!optimize}
            priority={priority}
            onError={() => setFailed(true)}
          />
        )}
      </div>
    );
  }

  return showPlaceholder ? (
    placeholder
  ) : (
    <Image
      src={resolved}
      alt={alt}
      fill
      className={imageClassName}
      sizes={sizes}
      unoptimized={!optimize}
      priority={priority}
      onError={() => setFailed(true)}
    />
  );
}
