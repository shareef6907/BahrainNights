-- Migration: raw source date/time text for the Bahrain Calendar scraper
-- Date: December 3, 2026
--
-- WHY
-- ---
-- Shareef's requirement for the Bahrain Calendar scraper is that our date is
-- 100% identical to the source's. That claim is only believable if the row
-- keeps the source's OWN strings verbatim, so that any future disagreement
-- can be settled by reading what the source actually said.
--
-- These four columns are that audit trail:
--   raw_date_text      — the source's raw start stamp (e.g. 20261204T090000Z)
--   raw_time_text      — the source's raw start time as displayed ("12:00 PM - 10:00 PM")
--   raw_end_date_text  — the source's raw end stamp
--   raw_end_time_text  — the derived end wall clock, in Bahrain
--
-- They are ADDITIVE and NULLABLE. No existing event/movie row is dropped,
-- rewritten or altered in any way by this migration.

-- =====================================================
-- EVENTS TABLE — raw source date/time audit trail
-- =====================================================
ALTER TABLE events ADD COLUMN IF NOT EXISTS raw_date_text TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS raw_time_text TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS raw_end_date_text TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS raw_end_time_text TEXT;

-- =====================================================
-- COMMENTS
-- =====================================================
COMMENT ON COLUMN events.raw_date_text IS
  'Verbatim source start stamp for the event (Bahrain Calendar scraper). Audit trail — never derived.';
COMMENT ON COLUMN events.raw_time_text IS
  'Verbatim source start time text for the event (Bahrain Calendar scraper), e.g. "12:00 PM - 10:00 PM".';
COMMENT ON COLUMN events.raw_end_date_text IS
  'Verbatim source end stamp for the event (Bahrain Calendar scraper).';
COMMENT ON COLUMN events.raw_end_time_text IS
  'End wall clock in Bahrain (UTC+03:00) for the event.';

-- =====================================================
-- VERIFICATION
-- =====================================================
-- Expect 4 columns on public.events:
--   raw_date_text, raw_time_text, raw_end_date_text, raw_end_time_text
