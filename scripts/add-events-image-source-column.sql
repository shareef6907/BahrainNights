-- add-events-image-source-column.sql
--
-- Records WHICH source supplied an event's image, so a missing poster is
-- explainable rather than mysterious.
--
-- The ingest fallback order is:
--   1. the source's own flyer (the listing card's <img>)
--   2. og:image from the event's own detail page
--   3. NULL — which the site renders as a branded placeholder
--
-- This column records which of the three won: 'flyer', 'og:image' or NULL.
--
-- NON-DESTRUCTIVE: a nullable column with no default. No existing row is
-- dropped, rewritten, or re-indexed. Existing rows read NULL, which means
-- "not recorded" — the same thing they already meant.

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS image_source text;

COMMENT ON COLUMN public.events.image_source IS
  'Which source supplied this event image: flyer | og:image | NULL (placeholder).';
