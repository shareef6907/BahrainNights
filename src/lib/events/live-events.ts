/**
 * IS IT HAPPENING RIGHT NOW?
 *
 * THE ONE RULE, IN ONE PLACE.
 *
 * The homepage's live section needs to answer a question the rest of the
 * site does not: is an event running AT THIS MOMENT? The rest of the
 * site asks about ranges - "is it on today", "is it this weekend" - and
 * the recurrence model answers that with the row's date range.
 *
 * "Is it live now" is NOT a range question. A weekly event whose row
 * spans six months is live for two hours on a Thursday, and for the
 * other four hundred and twenty-nine days it is not live at all. So the
 * rule has to be computed from the OCCURRENCE, never from the range.
 *
 * THE RULES
 * ---------
 *
 * 1. AN EVENT IS LIVE IF start <= now <= end, IN BAHRAIN TIME.
 *
 *    Bahrain is UTC+3 with no daylight saving, so "now" is the UTC
 *    instant plus three hours. The server's own clock is UTC, and
 *    comparing a Bahrain wall-clock time against a UTC instant is how
 *    a section shows the wrong events for three hours a day.
 *
 * 2. AN EVENT WITH NO END TIME IS LIVE FOR 4 HOURS AFTER ITS START,
 *    CAPPED AT 03:00 THE NEXT DAY.
 *
 *    Many rows carry a start time and no end. Four hours is the house
 *    window for an evening event. The cap matters: a 21:00 event with
 *    a four-hour tail would run until 01:00, and a 23:00 one until
 *    03:00 the next day - which is where the cap is.
 *
 * 3. A RECURRING OR MULTI-DAY EVENT CONTRIBUTES ONLY TODAY'S
 *    OCCURRENCE.
 *
 *    A daily exhibition that runs until April is live today at 09:00
 *    and not live tomorrow at 10:00, and it is never "live" for the
 *    whole range. The occurrence comes from the recurrence rule, using
 *    the SAME `occurrencesBetween` the rest of the site uses - so a
 *    weekly event on a Friday is live on a Friday and not on a
 *    Thursday.
 *
 * 4. EXCLUDE CANCELLED AND UNAPPROVED EVENTS.
 *
 *    `status` must be 'published' and `is_hidden` must be false. A
 *    quarantined row - one the event-quality gate rejected - is never
 *    live.
 *
 * 5. EXCLUDE AN EVENT WHOSE TIME IS UNKNOWN.
 *
 *    "Check listing", "TBA", "till late" and "ongoing" are not times.
 *    An event with no real time is not live; a time is never invented
 *    to make it live.
 *
 * 6. BAHRAIN ONLY.
 *
 *    The international events have their own section, and they never
 *    appear here.
 *
 * 7. A CONFIRMED VENUE AND A CONFIRMED TIME.
 *
 *    An event with no venue is not something a visitor can go to, so
 *    it is not "happening now" in any useful sense - it is an
 *    announcement. "Winter Village Returns to The Avenues" came
 *    through with `venue_name: null` and rendered as a card reading
 *    "TBA", which is a card that cannot be acted on.
 *
 *    So: no confirmed venue means not in the section. A confirmed
 *    time is already rule 5.
 *
 * WHAT THIS MODULE DELIBERATELY DOES NOT DO
 * ------------------------------------------
 *
 * It does not read `starts_at` / `end_at` for the start and the end.
 * Those are the row's RANGE - for a weekly event they span months -
 * and using them would put every recurring event permanently "live".
 * They are read only to recover the rule's own parameters.
 */

import { occurrencesBetween, type RecurrenceRule } from './recurrence';

/** Bahrain is UTC+3, with no daylight saving. */
export const BAHRAIN_UTC_OFFSET_MINUTES = 180;

/** A time the source did not give us. Never a real time. */
export const NOT_A_REAL_TIME =
  /\b(till late|until late|late|tba|tbd|to be announced|ongoing|daily|weekly|varies|check venue|check listing|see website|closed|no time|all day|all-day|opening soon)\b/i;

/** How long an event with no end time is treated as live, in hours. */
export const DEFAULT_LIVE_WINDOW_HOURS = 4;

/** The latest an evening event may run into: 03:00 the next day. */
export const LIVE_CUTOFF_HOUR = 3;

/** The row shape this module needs. Only the fields it reads. */
export interface LiveEventRow {
  id: string;
  title?: string | null;
  slug?: string | null;
  venue_name?: string | null;
  cover_url?: string | null;
  category?: string | null;
  /** The source's own description. */
  description?: string | null;
  /** The affiliate link. */
  affiliate_url?: string | null;
  /** The source's own booking link. */
  booking_url?: string | null;
  /** The source's listing URL. */
  source_url?: string | null;
  /** The row's date. */
  date?: string | null;
  /** The row's range start. */
  start_date?: string | null;
  /** The row's range end. */
  end_date?: string | null;
  /** The row's time. */
  time?: string | null;
  /** The occurrence's start time, when the source gave one. */
  start_time?: string | null;
  /** The occurrence's end time, when the source gave one. */
  end_time?: string | null;
  /** The row's range start, as an instant. */
  starts_at?: string | null;
  /** The row's range end, as an instant. */
  end_at?: string | null;
  country?: string | null;
  status?: string | null;
  is_hidden?: boolean | null;
  is_recurring?: boolean | null;
  recurrence_pattern?: string | null;
}

/** An event, with the times computed for one specific occurrence. */
export interface LiveEvent {
  id: string;
  title: string;
  slug: string;
  venue_name: string | null;
  cover_url: string | null;
  category: string | null;
  /** The source's own description, for the modal. */
  description: string | null;
  /** The affiliate link - the ticket link the modal's button uses. */
  affiliate_url: string | null;
  /** The source's own booking link. */
  booking_url: string | null;
  /** The source's listing URL. */
  source_url: string | null;
  /** The occurrence's date, Bahrain. */
  theDate: string;
  /** The occurrence's start time, Bahrain, HH:MM. */
  theStartTime: string;
  /** The occurrence's end time, Bahrain, HH:MM - or null when the
   *  source gave no end time and the 4-hour window applies. */
  theEndTime: string | null;
  /** The occurrence's start, as a UTC ISO string. */
  theStartsAt: string;
  /** The occurrence's end, as a UTC ISO string. */
  theEndsAt: string;
  /** True when the source gave no end time and the window applies. */
  theHasNoEndTime: boolean;
  /** True when the row is a recurrence. */
  theIsRecurring: boolean;
}

/* -------------------------------------------------------------------------- */
/* the clock                                                                   */
/* -------------------------------------------------------------------------- */

/** Bahrain's wall clock for a UTC instant, as YYYY-MM-DD HH:MM. */
export function bahrainWallClock(at: Date): { theDate: string; theTime: string } {
  const shifted = new Date(at.getTime() + BAHRAIN_UTC_OFFSET_MINUTES * 60 * 1000);
  return {
    theDate: shifted.toISOString().slice(0, 10),
    theTime: shifted.toISOString().slice(11, 16),
  };
}

/** Bahrain's date for a UTC instant. */
export function bahrainDate(at: Date): string {
  return bahrainWallClock(at).theDate;
}

/* -------------------------------------------------------------------------- */
/* the rule                                                                    */
/* -------------------------------------------------------------------------- */

/** Parse the row's recurrence rule, if it has one. */
export function parseRecurrenceRule(row: LiveEventRow): RecurrenceRule | null {
  if (!row.recurrence_pattern) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(row.recurrence_pattern);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<RecurrenceRule> & { time?: string };
  if (!r.frequency || !r.dtstart) return null;

  const startTime =
    r.time ||
    (row.start_time ? String(row.start_time).slice(0, 5) : row.time ? String(row.time).slice(0, 5) : null);

  return {
    frequency: r.frequency,
    interval: typeof r.interval === 'number' && r.interval > 0 ? r.interval : 1,
    byDay: Array.isArray(r.byDay) ? r.byDay : [],
    dtstart: r.dtstart,
    until: r.until ?? null,
    time: startTime,
  };
}

/**
 * IS THERE A CONFIRMED VENUE?
 *
 * An event with no venue cannot be acted on, so it is not "happening
 * now" - it is an announcement. "Winter Village Returns to The
 * Avenues" came through with `venue_name: null` and rendered as a
 * card reading "TBA".
 *
 * A venue the source itself marked as unknown - "TBA", "to be
 * announced", "check listing" - is not a confirmed venue either.
 */
export function hasConfirmedVenue(row: LiveEventRow): boolean {
  const venue = (row.venue_name || '').trim();
  if (!venue) return false;
  if (NOT_A_REAL_TIME.test(venue)) return false;
  return true;
}

/** Is this a real time the source gave us? */
export function isRealTime(value: string | null | undefined): value is string {
  if (!value) return false;
  const v = String(value).trim();
  if (!v) return false;
  if (NOT_A_REAL_TIME.test(v)) return false;
  return /^\d{1,2}:\d{2}(:\d{2})?$/.test(v);
}

/** Normalise a time to HH:MM. */
function normaliseTime(value: string): string {
  const v = String(value).trim();
  const m = v.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '00:00';
  return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
}

/** A UTC instant from a Bahrain wall-clock date and time. */
function bahrainInstant(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+03:00`);
}

/**
 * THE OCCURRENCES THIS ROW HAS TODAY.
 *
 * A non-recurring event happens on its own dates. A recurring event
 * happens today only if its RULE says so - which is what keeps a
 * Friday-night weekly event out of the Thursday section.
 */
export function occurrencesOn(row: LiveEventRow, date: string): string[] {
  const rule = parseRecurrenceRule(row);
  if (!rule) {
    /* no rule: it is a single event, on its own dates */
    const start = row.start_date || row.date;
    const end = row.end_date || row.start_date || row.date;
    if (!start || !end) return [];
    if (date < start || date > end) return [];
    return [date];
  }
  return occurrencesBetween(rule, date, date);
}

/**
 * DOES THIS EVENT HAPPEN ON THIS DATE?
 *
 * THE SHARED PREDICATE.
 *
 * It is built on the `occurrencesOn()` above - it is NOT a rewrite of
 * it, and it is NOT a copy of it. The homepage is the proof that
 * `occurrencesOn()` is right: it honours `byDay` correctly and it never
 * showed a Friday event on a Thursday.
 *
 * The /events listing's period chips - Today, This Weekend, This Week,
 * This Month - had their OWN check, and it was a plain date-RANGE
 * overlap. A weekly event's row spans weeks, so the overlap matched
 * every day in that range, and a Friday brunch, a Wednesday jazz night
 * and a Thursday drunch all appeared under "Today" on a Saturday.
 *
 * Two filters, one of them unaware of recurrence. That duplication was
 * the defect.
 *
 * So both now go through THIS, and there is one implementation.
 *
 * The row it takes is the shape `occurrencesOn()` needs.
 */
export function occursOnDate(
  row: Pick<
    LiveEventRow,
    'date' | 'start_date' | 'end_date' | 'is_recurring' | 'recurrence_pattern'
  >,
  isoDate: string
): boolean {
  return occurrencesOn(row as LiveEventRow, isoDate).length > 0;
}

/**
 * THE END OF ONE OCCURRENCE.
 *
 * The end time, or - when the source gave no end time - the four-hour
 * window, capped at 03:00 the next day.
 *
 * An end EARLIER than the start is past midnight, so it rolls to the
 * next day: a 19:00-02:30 event runs until 02:30 the following
 * morning.
 */
function endOfOccurrence(row: LiveEventRow, startsAt: Date): Date | null {
  const startDate = startsAt.toLocaleDateString('en-CA', { timeZone: 'Asia/Bahrain' });

  if (isRealTime(row.end_time)) {
    const endTime = normaliseTime(row.end_time as string);
    /*
     * THE END IS THE OCCURRENCE'S, NOT THE RANGE'S.
     *
     * `end_date` is the end of the ROW'S RANGE - for a weekly event
     * that is five weeks away - so it cannot be used as the end DATE
     * of an occurrence. Using it gave a 17:00-23:59 Thursday event an
     * end of 31 December, and it stayed "live" for five weeks.
     *
     * An occurrence ends on the day it starts, or on the next day when
     * the end time is past midnight.
     */
    let endsAt = bahrainInstant(startDate, endTime);
    if (endsAt <= startsAt) {
      endsAt = new Date(endsAt.getTime() + 24 * 3600 * 1000);
    }
    return endsAt;
  }

  /* no end time: four hours, capped at 03:00 the next day */
  let endsAt = new Date(startsAt.getTime() + DEFAULT_LIVE_WINDOW_HOURS * 3600 * 1000);
  const cutoff =
    new Date(`${startDate}T${String(LIVE_CUTOFF_HOUR).padStart(2, '0')}:00:00+03:00`).getTime() +
    24 * 3600 * 1000;
  if (endsAt.getTime() > cutoff) endsAt = new Date(cutoff);
  return endsAt;
}

/**
 * HAS THIS EVENT ALREADY ENDED?
 *
 * THE GUARD. It costs nothing and it is belt and braces.
 *
 * 103 rows were published, active and VISIBLE with their `end_at` in
 * the past. The importer was writing correct dates and times - the
 * defect was that no read path checked whether the event had ended.
 * So an event that finished yesterday could still appear in the
 * "Happening Now" strip, and a visitor could turn up to it.
 *
 * So every live surface checks this, regardless of what any importer
 * wrote:
 *
 *   - the Happening Now strip
 *   - the Starting Soon strip
 *   - the Today filter
 *   - any "live" surface
 *
 * `end_at` is the row's range end as an instant. It is the most
 * reliable end there is: the importer writes it from the SOURCE's own
 * end datetime.
 *
 * A row with no `end_at` is NOT treated as ended. Some rows - the
 * older imports, and the ones the calendar source wrote - have no end
 * instant, and guessing that they are finished would hide real
 * events. The occurrence's own end is used for those, further down.
 */
export function hasEnded(row: LiveEventRow, at: Date): boolean {
  if (!row.end_at) return false;
  const theEnd = new Date(row.end_at);
  if (isNaN(theEnd.getTime())) return false;
  return theEnd.getTime() < at.getTime();
}

/**
 * THE LIVE EVENT, for one row, at one moment.
 *
 * Returns null when the row is not live at that moment.
 */
export function liveEventFor(
  row: LiveEventRow,
  at: Date
): LiveEvent | null {
  /* 4. cancelled and unapproved are never live */
  if (row.status && row.status !== 'published') return null;
  if (row.is_hidden) return null;

  /* 6. Bahrain only. A row with no country IS Bahrain. */
  if (row.country && row.country !== 'Bahrain') return null;

  /*
   * THE GUARD. An event whose end has passed is never live, whatever
   * any importer wrote.
   */
  if (hasEnded(row, at)) return null;

  const { theDate: today } = bahrainWallClock(at);
  const yesterday = new Date(
    new Date(`${today}T00:00:00Z`).getTime() - 24 * 3600 * 1000
  ).toISOString().slice(0, 10);

  /* 5. a real time, or nothing */
  const startTime = isRealTime(row.start_time)
    ? normaliseTime(row.start_time)
    : isRealTime(row.time)
      ? normaliseTime(row.time)
      : null;
  if (!startTime) return null;

  /* 7. a confirmed venue, or nothing */
  if (!hasConfirmedVenue(row)) return null;

  /*
   * 3. TODAY'S OCCURRENCE, OR YESTERDAY'S THAT RAN INTO TODAY.
   *
   * At 02:00 Bahrain it is the 11th, but an event that started at
   * 19:00 on the 10th and runs to 02:30 IS STILL RUNNING. So the
   * occurrence is looked for on today AND on yesterday, and the one
   * that is actually running wins.
   *
   * This is not a corner case: an evening event that ends at 02:30 is
   * on the site every night, and a section that only looked at today's
   * date would drop it for its last three and a half hours.
   */
  const todayOccurs = occurrencesOn(row, today).length > 0;
  const yesterdayOccurs = occurrencesOn(row, yesterday).length > 0;
  if (!todayOccurs && !yesterdayOccurs) return null;

  const candidates: Date[] = [];
  if (todayOccurs) candidates.push(bahrainInstant(today, startTime));
  if (yesterdayOccurs) candidates.push(bahrainInstant(yesterday, startTime));

  /* the occurrence that is running right now */
  const startsAt = candidates.find((s) => {
    const end = endOfOccurrence(row, s);
    return end !== null && at >= s && at <= end;
  });
  if (!startsAt) return null;

  /* the end */
  const hasRealEnd = isRealTime(row.end_time);
  const endTime = hasRealEnd ? normaliseTime(row.end_time as string) : null;
  const endsAt = endOfOccurrence(row, startsAt)!;

  /* 1. live if start <= now <= end */
  if (at < startsAt || at > endsAt) return null;

  const rule = parseRecurrenceRule(row);

  return {
    id: row.id,
    title: row.title || 'Event',
    slug: row.slug || '',
    venue_name: row.venue_name || null,
    cover_url: row.cover_url || null,
    category: row.category || null,
    description: row.description || null,
    affiliate_url: row.affiliate_url || null,
    booking_url: row.booking_url || null,
    source_url: row.source_url || null,
    theDate: today,
    theStartTime: startTime,
    theEndTime: endTime,
    theStartsAt: startsAt.toISOString(),
    theEndsAt: endsAt.toISOString(),
    theHasNoEndTime: !hasRealEnd,
    theIsRecurring: !!rule || !!row.is_recurring,
  };
}

/**
 * EVERYTHING LIVE AT ONE MOMENT.
 */
export function liveEventsAt(rows: LiveEventRow[], at: Date): LiveEvent[] {
  const out: LiveEvent[] = [];
  for (const row of rows) {
    const e = liveEventFor(row, at);
    if (e) out.push(e);
  }
  out.sort((a, b) => a.theStartsAt.localeCompare(b.theStartsAt));
  return out;
}

/**
 * EVERYTHING STARTING IN THE NEXT N HOURS.
 *
 * The "starting soon" fallback, for when nothing is live.
 */
export function startingSoon(
  rows: LiveEventRow[],
  at: Date,
  withinHours = 6
): LiveEvent[] {
  const { theDate: today } = bahrainWallClock(at);
  const horizon = at.getTime() + withinHours * 3600 * 1000;
  const out: LiveEvent[] = [];

  for (const row of rows) {
    if (row.status && row.status !== 'published') continue;
    if (row.is_hidden) continue;
    if (row.country && row.country !== 'Bahrain') continue;

    /*
     * THE GUARD. An event that has already ended is never "starting
     * soon", whatever any importer wrote.
     */
    if (hasEnded(row, at)) continue;

    if (!occurrencesOn(row, today).length) continue;

    const startTime = isRealTime(row.start_time)
      ? normaliseTime(row.start_time)
      : isRealTime(row.time)
        ? normaliseTime(row.time)
        : null;
    if (!startTime) continue;

    /* 7. a confirmed venue, or nothing */
    if (!hasConfirmedVenue(row)) continue;

    const startsAt = bahrainInstant(today, startTime);
    if (startsAt <= at || startsAt.getTime() > horizon) continue;

    const hasRealEnd = isRealTime(row.end_time);
    const endsAt = endOfOccurrence(row, startsAt)!;

    const rule = parseRecurrenceRule(row);
    out.push({
      id: row.id,
      title: row.title || 'Event',
      slug: row.slug || '',
      venue_name: row.venue_name || null,
      cover_url: row.cover_url || null,
      category: row.category || null,
      description: row.description || null,
      affiliate_url: row.affiliate_url || null,
      booking_url: row.booking_url || null,
      source_url: row.source_url || null,
      theDate: today,
      theStartTime: startTime,
      theEndTime: hasRealEnd ? normaliseTime(row.end_time as string) : null,
      theStartsAt: startsAt.toISOString(),
      theEndsAt: endsAt.toISOString(),
      theHasNoEndTime: !hasRealEnd,
      theIsRecurring: !!rule || !!row.is_recurring,
    });
  }

  out.sort((a, b) => a.theStartsAt.localeCompare(b.theStartsAt));
  return out;
}
