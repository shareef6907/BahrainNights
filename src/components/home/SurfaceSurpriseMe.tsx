'use client';

/**
 * <SurfaceSurpriseMe> — the "Surprise Me" picker, scoped to ONE surface.
 *
 * THE BUG (3 Dec 2026): "Surprise Me does nothing on the Places and
 * Attractions surfaces."
 *
 * The diagnosed causes, in the order they turned out to be true:
 *
 *  a) The place options linked to `/venues/<slug>`, and there is NO
 *     `[slug]` route under `/venues` — so every place "surprise" was a 404.
 *     The Places detail route is `/places/<slug>`.
 *  b) The attraction options included 79 INACTIVE attractions. The
 *     attraction detail page looks its row up with
 *     `.eq('slug', slug).eq('is_active', true)`, so 79 of the 116 rows
 *     linked to a 404. Only the active ones are offered now.
 *  c) The picker was homepage-only, so on Places and Attractions there was
 *     nothing to pick from at all.
 *
 * This component puts the picker on a surface, drawing ONLY from that
 * surface's CURRENTLY FILTERED SET — so it respects every filter the visitor
 * has already applied (category, date, search, country).
 *
 * The country scope is read from the URL (`?country=`), which is why the
 * Places country selector stores its selection there.
 */
import { useMemo } from 'react';
import SurpriseMe, { SurpriseOption } from '@/components/home/SurpriseMe';

export interface SurfaceSurpriseMeProps {
  kind: 'events' | 'places' | 'attractions';
  options: SurpriseOption[];
  /**
   * The country the visitor has selected, read from `?country=` by the
   * PARENT. It is a prop rather than a `useSearchParams()` call here,
   * because a client component that calls `useSearchParams()` outside a
   * Suspense boundary makes the App Router skip rendering that subtree —
   * the picker simply does not appear.
   */
  country?: string | null;
}

export default function SurfaceSurpriseMe({ kind, options, country = null }: SurfaceSurpriseMeProps) {
  // Only mount the picker when there is something to pick from — an empty
  // floating button is worse than none.
  const hasOptions = options.length > 0;

  const scoped = useMemo(
    () => ({ options, kind, country }),
    [options, kind, country]
  );

  if (!hasOptions) return null;

  return (
    <div data-testid="surface-surprise-me" data-options={options.length}>
      <SurpriseMe
        events={[]}
        places={[]}
        attractions={[]}
        scope={scoped}
      />
    </div>
  );
}
