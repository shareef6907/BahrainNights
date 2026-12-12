-- ============================================================================
--  THE EMAIL LOG
--
--  Run by Shareef. Premiera does NOT run migrations - this file is the
--  statement, for the owner to apply.
--
--  WHY
--
--  Venue email used to leave no trace beyond a Vercel log line nobody
--  reads. When delivery broke there was no way to tell WHICH venues were
--  affected, WHEN it broke, or whether a given venue had ever been
--  emailed at all.
--
--  This table records every attempt: recipient, template, status, error,
--  timestamp. It is also what the admin backfill list reads to show which
--  venues have and have not received their welcome email.
--
--  IT IS ADDITIVE
--
--  Creates one new table. It does not touch the live `events` table or any
--  other existing table, and it changes no data.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.email_log (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),

  -- WHO IT WAS FOR
  recipient    text        NOT NULL,

  -- WHICH TEMPLATE
  -- 'venue_registration' | 'venue_approval' | 'venue_rejection' |
  -- 'venue_welcome' | 'venue_welcome_manual' | 'event_submission' |
  -- 'event_approval' | 'event_rejection' | 'password_reset' |
  -- 'password_changed' | 'contact_notification' | 'contact_confirmation' |
  -- 'other'
  template     text        NOT NULL,

  -- DID IT GO
  status       text        NOT NULL CHECK (status IN ('sent', 'failed')),

  -- IF NOT, WHY
  error        text,

  -- WHICH VENUE, WHEN THERE IS ONE
  venue_id     uuid,
  venue_slug   text,

  -- THE SES MESSAGE ID, WHEN IT WENT
  message_id   text,

  -- WHAT TRIGGERED IT
  -- 'registration' | 'approval' | 'rejection' | 'manual'
  trigger      text,

  -- WHEN
  sent_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT email_log_template_not_blank CHECK (length(btrim(template)) > 0),
  CONSTRAINT email_log_recipient_not_blank CHECK (length(btrim(recipient)) > 0)
);

-- ============================================================================
--  INDEXES
--
--  The admin list reads by venue, and "has this venue been emailed?" is
--  asked per venue, so venue_id is the index that matters.
-- ============================================================================

CREATE INDEX IF NOT EXISTS email_log_venue_id_idx
  ON public.email_log (venue_id);

CREATE INDEX IF NOT EXISTS email_log_venue_slug_idx
  ON public.email_log (venue_slug);

CREATE INDEX IF NOT EXISTS email_log_template_idx
  ON public.email_log (template);

-- Recent attempts, newest first. A partial index keeps it small.
CREATE INDEX IF NOT EXISTS email_log_sent_at_idx
  ON public.email_log (sent_at DESC);

-- "Has this venue had a WELCOME email?" - the backfill list's hot path.
CREATE INDEX IF NOT EXISTS email_log_template_sent_at_idx
  ON public.email_log (template, sent_at DESC);

-- ============================================================================
--  COMMENTS
-- ============================================================================

COMMENT ON TABLE public.email_log IS
  'Every email attempt made by the app: recipient, template, status, error and timestamp. Read by the admin backfill list.';

COMMENT ON COLUMN public.email_log.status IS
  'sent = SES accepted the message. failed = it did not, and `error` says why.';

COMMENT ON COLUMN public.email_log.error IS
  'The failure reason when status is failed. Null when sent.';

COMMENT ON COLUMN public.email_log.message_id IS
  'The AWS SES MessageId, when the message was accepted.';

COMMENT ON COLUMN public.email_log.trigger IS
  'What caused the attempt: registration, approval, rejection or manual.';
