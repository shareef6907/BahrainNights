-- ============================================================================
-- 2026-12-06  Premiera: verification + rank-history tables
-- ============================================================================
-- RUN THIS IN THE SUPABASE SQL EDITOR. It is idempotent.
--
-- AUTHORISED BY
-- ---

-- The brief, Sec 13.2 item 2 (6 Dec 2026):
--
--   "Verification tables (Sec 14.6). Approved. Create them as NEW tables —
--    `event_verification` keyed by `event_id`, `event_sources`, `seo_rank_history`
--    — never as new columns on the live `events` table. Additive only, so
--    nothing on the read path can break. You write the DDL; Max runs the
--    migration; Shareef confirms in Supabase."
--
-- PREMiera wrote this DDL. Max runs the migration. Shareef confirms in Supabase.
--
-- WHY ADDITIVE ONLY
-- -----------------
-- The `events` table is 73 columns wide and is read by every listing surface
-- on the site. The listing filter is:
--
--     country = 'Bahrain' AND status = 'published' AND is_hidden = false
--     AND end_at > now()
--
-- Adding a column to `events` changes the shape of every SELECT that touches
-- it, including the ones the site-health gate reads. A new table cannot do
-- that. Nothing here changes the read path.
--
-- WHY VERIFICATION RECORDS MUST LIVE IN A TABLE AND NOT IN MEMORY
-- -------------------------------------------------------------
-- Brief Sec 6.4: "Every event row carries, in the database, a verification
-- object. No row without a complete object may be rendered." A verification
-- record that lives only in the agent's run memory cannot satisfy that: it
-- cannot be queried, and it cannot be used to prove a claim to Shareef.
-- Without this table, gates 01 (no unverified content) and 03 (freshness)
-- can never pass for a full page set - they were measured failing on that
-- basis on 6 Dec 2026 (37 of 42 rendered events had no verification record).
--
-- TIMEZONE
-- ---------
-- Every timestamp column is `timestamptz` and is written in Bahrain time
-- (+03:00, no DST). The agent converts before writing; these columns must not
-- be given a naive local time.
-- ============================================================================


-- ---------------------------------------------------------------------------
-- 1. event_verification — ONE row per event, the verdict for that event
-- ---------------------------------------------------------------------------
-- Keyed by event_id, matching the brief's Sec 6.4 record. The event row
-- itself is NOT modified: this table sits beside it.
--
-- status is constrained to the exact set the brief defines, so an invalid
-- status cannot be written by a buggy caller.
CREATE TABLE IF NOT EXISTS event_verification (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- The event this record is about. ON DELETE CASCADE: when an event row is
  -- removed, its verification record goes with it. A verification record
  -- without an event is meaningless.
  event_id            uuid NOT NULL
                        REFERENCES public.events(id) ON DELETE CASCADE,

  -- The brief's Sec 6.4 fields.
  title               text,
  verified_at         timestamptz NOT NULL DEFAULT now(),
  verified_by         text NOT NULL DEFAULT 'premiera',
  expires_at          timestamptz,

  status              text NOT NULL
                        CHECK (status IN (
                          'VERIFIED',
                          'PENDING_SECOND_SOURCE',
                          'UNVERIFIED_NO_TIER_A',
                          'SOURCE_CONFLICT',
                          'POSSIBLY_CANCELLED',
                          'PAST',
                          'STALE'
                        )),

  -- Fields that were deliberately NOT published because no source established
  -- them. An empty array means every field was sourced. A populated array is
  -- the record of an omission, which is the correct behaviour: omit a price
  -- rather than guess one.
  fields_omitted_for_lack_of_source text[] NOT NULL DEFAULT '{}',

  -- A conflict is recorded with BOTH values and BOTH urls, so it can be
  -- adjudicated later without re-fetching.
  conflicts           jsonb NOT NULL DEFAULT '[]'::jsonb,

  -- Brief Sec 6.4 shows `expires_at` as the freshness horizon. This index
  -- serves the "what is stale right now" query that Phase 1 runs.
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.event_verification IS
  'One verification record per event (brief Sec 6.4). Additive: the events table is NOT modified.';
COMMENT ON COLUMN public.event_verification.status IS
  'VERIFIED | PENDING_SECOND_SOURCE | UNVERIFIED_NO_TIER_A | SOURCE_CONFLICT | POSSIBLY_CANCELLED | PAST | STALE';
COMMENT ON COLUMN public.event_verification.fields_omitted_for_lack_of_source IS
  'Fields deliberately omitted because no source established them (brief Sec 6.3).';
COMMENT ON COLUMN public.event_verification.expires_at IS
  'Freshness horizon. 72h for /today, /this-weekend, /cinema; 7d for month and category pages.';

-- One record per event. The latest wins on update.
CREATE UNIQUE INDEX IF NOT EXISTS event_verification_event_id_key
  ON public.event_verification (event_id);

-- The Phase 1 expiry/staleness sweep and the Gate 03 freshness check.
CREATE INDEX IF NOT EXISTS event_verification_status_expires_idx
  ON public.event_verification (status, expires_at);


-- ---------------------------------------------------------------------------
-- 2. event_sources — the evidence behind a verification record
-- ---------------------------------------------------------------------------
-- Brief Sec 6.2: two independent sources, at least one Tier A. "Two pages on
-- the same domain are one source." The `domain` column exists so that
-- independence can be checked in SQL rather than by hand.
--
-- evidence_snippet_hash is the sha256 of the raw fetched body. The raw body
-- itself is stored gzipped under ~/.hermes/premiera/evidence/YYYY-MM-DD/ by
-- the agent; this table records which file and which hash, so "how do you
-- know this price" is answerable by pointing at a file.
CREATE TABLE IF NOT EXISTS event_sources (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  event_id            uuid NOT NULL
                        REFERENCES public.events(id) ON DELETE CASCADE,

  -- 'A' (may establish price, time and date) or 'B' (may only corroborate
  -- existence). Tier C is never a source and has no place in this table.
  tier                text NOT NULL CHECK (tier IN ('A', 'B')),

  url                 text NOT NULL,

  -- The registrable domain, extracted from url. Two rows with the same
  -- domain are ONE source (brief Sec 6.2).
  domain              text NOT NULL,

  http_status         integer,

  fetched_at          timestamptz NOT NULL DEFAULT now(),

  -- Which fields this source actually established, e.g.
  -- {start_date,start_time,venue,price_from}. Only Tier A may establish
  -- price, time and date.
  fields_established  text[] NOT NULL DEFAULT '{}',

  -- sha256 of the raw fetched body.
  evidence_snippet_hash text,

  -- Where the raw gzipped body is stored on disk.
  raw_path            text,

  created_at          timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.event_sources IS
  'The evidence behind an event_verification row (brief Sec 6.2/6.4).';
COMMENT ON COLUMN public.event_sources.domain IS
  'Registrable domain. Two sources on the same domain count as ONE source (brief Sec 6.2).';

CREATE INDEX IF NOT EXISTS event_sources_event_id_idx
  ON public.event_sources (event_id);
CREATE INDEX IF NOT EXISTS event_sources_domain_idx
  ON public.event_sources (domain);


-- ---------------------------------------------------------------------------
-- 3. seo_rank_history — the rank history for the brief's Sec 4 keyword set
-- ---------------------------------------------------------------------------
-- One row per (date, keyword, url). GSC LAGS 2-3 DAYS, so `data_date` is the
-- GSC response's own date, NOT the date the row was written. `segment` records
-- which country segment the row is for ('BHR' for Bahrain).
CREATE TABLE IF NOT EXISTS seo_rank_history (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- The GSC data date, i.e. the day the impressions actually happened.
  date                date NOT NULL,

  keyword             text NOT NULL,
  url                 text,

  gsc_position        numeric(6,2),
  impressions         integer NOT NULL DEFAULT 0,
  clicks              integer NOT NULL DEFAULT 0,
  ctr                 numeric(8,6),

  -- The GSC response's data date. Different from `date` only when the row is
  -- written from a backfill; kept separate because every report must state
  -- which date the number belongs to.
  data_date           date NOT NULL,

  -- 'BHR' for the Bahrain country segment, or 'ALL'.
  segment             text NOT NULL DEFAULT 'BHR',

  -- 'WON' (position <= 1.5 over 7d on >= 30 impressions), or
  -- 'IMPROVING' | 'FLAT' | 'LOSING'. The brief Sec 1.2 defines WON exactly;
  -- the other three are the only other states.
  state               text CHECK (state IN ('WON', 'IMPROVING', 'FLAT', 'LOSING')),

  created_at          timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.seo_rank_history IS
  'GSC rank history for the brief Sec 4 keyword set. data_date lags 2-3 days behind the write.';
COMMENT ON COLUMN public.seo_rank_history.data_date IS
  'The GSC response data date. Always state it in a report (brief Sec 10).';

-- One row per (date, keyword, url, segment): re-running a pull for the same
-- window updates rather than duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS seo_rank_history_unique
  ON public.seo_rank_history (date, keyword, coalesce(url, ''), segment);

-- The trailing 7-day and 28-day delta queries.
CREATE INDEX IF NOT EXISTS seo_rank_history_keyword_date_idx
  ON public.seo_rank_history (keyword, date DESC);
CREATE INDEX IF NOT EXISTS seo_rank_history_url_idx
  ON public.seo_rank_history (url);


-- ---------------------------------------------------------------------------
-- 4. seo_runs — one row per daily run, so a report claim is checkable
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS seo_runs (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  run_mode            text NOT NULL
                        CHECK (run_mode IN ('main', 'evening', 'weekendflip', 'weekflip', 'monthflip')),

  started_at          timestamptz NOT NULL DEFAULT now(),
  finished_at         timestamptz,

  status              text NOT NULL DEFAULT 'RUNNING'
                        CHECK (status IN ('RUNNING', 'PUBLISHED', 'HELD', 'FAILED')),

  gates_passed        integer NOT NULL DEFAULT 0,
  gates_total         integer NOT NULL DEFAULT 18,

  urls_changed        integer NOT NULL DEFAULT 0,

  -- Taken from `git rev-parse HEAD`, never hand-written.
  commit_sha          text,

  -- The Vercel deployment id, when one happened.
  deploy_id           text,

  -- Whether the live page was actually confirmed to carry the change.
  -- Never inferred from a merge (brief Sec 13.2 item 3).
  live_confirmed      boolean NOT NULL DEFAULT false,

  report_path         text,

  -- The model tier actually used, per brief Appendix D.
  model_tier          text CHECK (model_tier IN ('1', '2', '3')),

  created_at          timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.seo_runs IS
  'One row per daily run. A single query confirms or contradicts any claim in a daily report.';

CREATE UNIQUE INDEX IF NOT EXISTS seo_runs_unique
  ON public.seo_runs (run_mode, started_at);


-- ---------------------------------------------------------------------------
-- 5. competitor_gaps — Section 11 coverage-gap tracking
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competitor_gaps (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  date                date NOT NULL DEFAULT current_date,
  competitor_domain   text NOT NULL,
  event_title         text NOT NULL,
  source_url          text,

  status              text NOT NULL DEFAULT 'FOUND'
                        CHECK (status IN ('FOUND', 'IN_PIPELINE', 'VERIFIED', 'PUBLISHED', 'REJECTED')),

  entered_pipeline_at timestamptz,

  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS competitor_gaps_unique
  ON public.competitor_gaps (date, competitor_domain, event_title);


-- ---------------------------------------------------------------------------
-- 6. incidents — brief Sec 12 failure modes, with the raw error
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS incidents (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  date                date NOT NULL DEFAULT current_date,

  -- The brief's Sec 12 failure-mode number, e.g. 3 for PARSER_SUSPECT.
  failure_mode_ref    text NOT NULL,

  severity            text NOT NULL DEFAULT 'MEDIUM'
                        CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),

  -- The raw error, verbatim. A report that says "it failed" without the raw
  -- error is not a report.
  raw_error           text NOT NULL,

  action_taken        text,
  escalated           boolean NOT NULL DEFAULT false,

  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS incidents_date_idx
  ON public.incidents (date DESC);

-- ============================================================================
-- VERIFY (run these after the migration)
-- ============================================================================
-- SELECT count(*) FROM public.event_verification;
-- SELECT count(*) FROM public.event_sources;
-- SELECT count(*) FROM public.seo_rank_history;
-- SELECT count(*) FROM public.seo_runs;
--
-- Confirm the live events table is UNCHANGED - the additive guarantee:
-- SELECT count(*) FROM information_schema.columns
--  WHERE table_name = 'events';
-- (was 73 before this migration; it must still be 73)
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 7. showtime_verification + showtime_sources — the CINEMA half
-- ---------------------------------------------------------------------------
-- Brief Sec 13.2 item 4 (6 Dec 2026): "Max builds INGESTION for VOX, Cineco,
-- Mukta and Novo plus the schema; you own VERIFICATION of what lands and the
-- page content."
--
-- WHY THIS EXISTS — MEASURED, NOT ASSUMED
-- ----------------------------------------
-- The live `showtimes` table has 12 columns and 0 rows:
--
--     id, movie_id, cinema_id, showtime (timestamptz), format, language,
--     screen_number, booking_url, price_standard, price_vip, is_active,
--     created_at
--
-- `showtime` is a timestamptz, so the DATE is inside the value. That is good.
-- But there are NO PROVENANCE COLUMNS: no source_url, no source_tier, no
-- fetched_at, no raw text.
--
-- A row with no provenance cannot be verified. It cannot be traced to a Tier A
-- source, so it cannot be established that anyone ever SAW that time on that
-- page. A timestamptz on its own is a value with no witness - and a scraper
-- that mis-parsed "8:30 PM" produces a perfectly valid timestamptz that is
-- simply wrong. The raw text has to sit BESIDE the parsed value so the two
-- can be compared, which is the same rule the event pipeline follows.
--
-- So the provenance lives in NEW tables beside `showtimes`, exactly as
-- Sec 13.2 item 2 prescribes for events: additive, never as columns on the
-- live table. `showtimes` is Max's ingestion target and is NOT modified.
--
-- The brief's Appendix C lists a `cinema_showtimes` table with
-- (id, cinema, screen, movie_id, show_datetime_bh, verified_at, source_url).
-- The live table is named `showtimes` and has a different shape, so these two
-- companion tables serve the same purpose against the table that actually
-- exists.

CREATE TABLE IF NOT EXISTS showtime_verification (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- The landed showtime this record is about. ON DELETE CASCADE: when the
  -- showtime row is removed, its verification record goes with it.
  showtime_id         uuid NOT NULL
                        REFERENCES public.showtimes(id) ON DELETE CASCADE,

  verified_at         timestamptz NOT NULL DEFAULT now(),
  verified_by         text NOT NULL DEFAULT 'premiera',

  -- VERIFIED | HELD | PAST | INCOMPLETE | CONFLICT
  --   HELD       - provenance missing, or the source is not Tier A
  --   PAST       - the screening already started, in Bahrain time
  --   INCOMPLETE - the source stated no usable time (TBA); never defaulted
  --   CONFLICT   - the stored instant disagrees with the source's literal text
  status              text NOT NULL
                        CHECK (status IN (
                          'VERIFIED', 'HELD', 'PAST', 'INCOMPLETE', 'CONFLICT'
                        )),

  -- The showtime instant as published, with the Bahrain offset. NULL when the
  -- showtime is held - a held showtime has no publishable instant.
  show_datetime_bh    timestamptz,

  -- The source's literal wall-clock string, verbatim ("20:00", "8:30 PM").
  -- Stored so "did the source actually say this?" is always answerable later,
  -- and so the parsed value can be re-derived and checked against it.
  raw_showtime_text   text,

  -- The reason a showtime is not publishable, in words. A held row with no
  -- reason is an unexplained row.
  reason              text,

  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.showtime_verification IS
  'One verification record per landed showtime (brief Sec 13.2 item 4). showtimes itself is NOT modified.';
COMMENT ON COLUMN public.showtime_verification.show_datetime_bh IS
  'The publishable instant, always in Bahrain time (+03:00, no DST).';
COMMENT ON COLUMN public.showtime_verification.raw_showtime_text IS
  'The source''s literal time text, stored verbatim beside the parsed value so the two can be compared.';

CREATE UNIQUE INDEX IF NOT EXISTS showtime_verification_showtime_id_key
  ON public.showtime_verification (showtime_id);
CREATE INDEX IF NOT EXISTS showtime_verification_status_idx
  ON public.showtime_verification (status);

CREATE TABLE IF NOT EXISTS showtime_sources (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  showtime_id         uuid NOT NULL
                        REFERENCES public.showtimes(id) ON DELETE CASCADE,

  -- 'A' may establish a showtime. 'B' may only corroborate that a screening
  -- exists. Tier C is never a source.
  tier                text NOT NULL CHECK (tier IN ('A', 'B')),

  url                 text NOT NULL,

  -- The registrable domain. Two sources on one domain count as ONE source.
  domain              text NOT NULL,

  http_status         integer,
  fetched_at          timestamptz NOT NULL DEFAULT now(),

  -- Which parts of the showtime this source actually stated, e.g.
  -- {show_datetime, cinema, movie, format}. Only Tier A may establish a time.
  fields_established  text[] NOT NULL DEFAULT '{}',

  -- sha256 of the raw fetched body; the gzipped body lives under
  -- ~/.hermes/premiera/evidence/YYYY-MM-DD/ and raw_path records which file.
  evidence_snippet_hash text,
  raw_path            text,

  created_at          timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.showtime_sources IS
  'The provenance for a landed showtime. Without it a showtime cannot be verified.';

CREATE INDEX IF NOT EXISTS showtime_sources_showtime_id_idx
  ON public.showtime_sources (showtime_id);
CREATE INDEX IF NOT EXISTS showtime_sources_domain_idx
  ON public.showtime_sources (domain);

-- ============================================================================
-- VERIFY (run these after the migration)
-- ============================================================================
-- SELECT count(*) FROM public.event_verification;
-- SELECT count(*) FROM public.event_sources;
-- SELECT count(*) FROM public.seo_rank_history;
-- SELECT count(*) FROM public.seo_runs;
-- SELECT count(*) FROM public.showtime_verification;
-- SELECT count(*) FROM public.showtime_sources;
--
-- Confirm the live tables are UNCHANGED - the additive guarantee:
-- SELECT count(*) FROM information_schema.columns WHERE table_name = 'events';
-- (was 73 before this migration; it must still be 73)
-- SELECT count(*) FROM information_schema.columns WHERE table_name = 'showtimes';
-- (was 12 before this migration; it must still be 12)
-- ============================================================================
