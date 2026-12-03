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
 * This is now a thin wrapper over the shared <SafeImage>, which is the ONE
 * image component for the whole site — a movie poster and an event flyer are
 * the same problem, and they are fixed in the same place.
 *
 * Usage:
 *   <PosterImage src={m.poster} alt={m.title} title={m.title} fill />
 *   <PosterImage src={m.poster} alt={m.title} title={m.title}
 *                width={300} height={450} className="w-full h-[280px]" />
 */
import SafeImage, { canOptimize, normalizePosterSrc } from '@/components/common/SafeImage';

export { canOptimize, normalizePosterSrc };

export type { SafeImageProps as PosterImageProps } from '@/components/common/SafeImage';

export default function PosterImage(props: React.ComponentProps<typeof SafeImage>) {
  return <SafeImage {...props} placeholderTestId="poster-placeholder" />;
}
