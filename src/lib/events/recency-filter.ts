/*
 * THE MODULE IS DELIBERATELY SELF-CONTAINED.
 *
 * It needs three things from ./recurrence: the 14-day limit, the day
 * count and the occurrence calculator. They are duplicated here rather
 * than imported so that this file can be loaded by plain Node (which
 * strips the types but cannot resolve an extensionless relative import)
 * as well as by Next.
 *
 * The duplication is small and the two files are pinned to each other by
 * the test suite: scripts/audit/test-recency-filter.mjs checks the same
 * behaviour, and scripts/audit/test-recurrence-model.mjs checks the
 * source of truth.
 */
const MAX_UNCONFIRMED_RANGE_DAYS = 14;

/** The ISO day of the week for a YYYY-MM-DD string. Monday = 1 ... Sunday = 7. */
export function isoDayOfWeek(dateStr: string): number {
  const js = new Date(dateStr + 'T00:00:00Z').getUTCDay();
  return js === 0 ? 7 : js;
}

export function daysBetween(start: string, end: string): number {
  return Math.round(
    (new Date(end + 'T00:00:00Z').getTime() - new Date(start + 'T00:00:00Z').getTime()) / 86400000
  );
}

/**
 * The occurrences of a rule between two dates inclusive.
 *
 * The same algorithm as src/lib/events/recurrence.ts. A weekly rule with
 * byDay [5] (Friday) runs on every Friday from dtstart to until.
 */
export function occurrencesBetween(
  rule: { frequency: string; interval: number; byDay: number[]; dtstart: string; until: string | null },
  from: string,
  to: string
): string[] {
  const out: string[] = [];
  const start = rule.dtstart;
  const end = rule.until && rule.until < to ? rule.until : to;
  if (end < start || end < from) return out;

  const cursor = new Date(start + 'T00:00:00Z');
  const stop = new Date(end + 'T00:00:00Z');
  const MAX_ITER = 800;

  let iterations = 0;
  while (cursor <= stop && iterations < MAX_ITER) {
    iterations++;
    const iso = cursor.toISOString().slice(0, 10);
    const dow = isoDayOfWeek(iso);

    let matches = false;
    if (rule.frequency === 'daily') {
      matches = true;
    } else if (rule.frequency === 'weekly') {
      matches = rule.byDay.length
        ? rule.byDay.includes(dow)
        : dow === isoDayOfWeek(rule.dtstart);
    } else if (rule.frequency === 'monthly') {
      matches = cursor.getUTCDate() === new Date(rule.dtstart + 'T00:00:00Z').getUTCDate();
    }

    if (matches && iso >= from && iso <= to) out.push(iso);

    if (rule.frequency === 'monthly') {
      cursor.setUTCMonth(cursor.getUTCMonth() + rule.interval);
    } else {
      cursor.setUTCDate(
        cursor.getUTCDate() + rule.interval * (rule.frequency === 'weekly' ? 7 : 1)
      );
    }
  }
  return out;
}

/**
 * THE RECENCY-PAGE RULE.
 *
 * THE HARD RULE
 * -------------
 * An event whose range is over 14 days may not render on any recency
 * page until a human has confirmed it.
 *
 * WHY
 * ---
 * A weekly venue night was being stored as one row spanning months. The
 * range matched every date in it, so the event rendered on /today and
 * /this-weekend every single day, forever. The recency page's filter
 * compares `start_date` to the requested day - so a row starting in June
 * would not match today, but a row whose range CONTAINS today was still
 * "upcoming" in the database and still counted, and the card showed the
 * whole range.
 *
 * So the rule has two halves:
 *
 *   1. A row whose range is over 14 days and which carries NO recurrence
 *      rule and NO human confirmation is excluded from every recency
 *      page. It is a quarantine list, not a listing.
 *
 *   2. A row that DOES carry a recurrence rule matches a recency page
 *      only on the days the rule actually fires. "Friday - Cielo
 *      Oriental Night" appears on Fridays, and on no other day.
 *
 * A confirmed long range - a genuine festival, confirmed by a human - is
 * allowed, and it is matched the same way: by the days it runs on.
 */

export interface RecencyMatchInput {
  start_date: string | null;
  end_date: string | null;
  date: string | null;
  /** The JSON rule, when the row has one. */
  recurrence_pattern: string | null;
  /** The ISO days the rule runs on, when the row has them. */
  recurrence_days: string | null;
  /** True when a human has confirmed this row individually. */
  humanConfirmed?: boolean;
}

/** The parsed rule shape the adapter writes. */
export interface StoredRule {
  frequency: 'none' | 'daily' | 'weekly' | 'monthly';
  interval: number;
  byDay: number[];
  dtstart: string;
  until: string | null;
  time: string | null;
}

export function parseStoredRule(raw: string | null): StoredRule | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw);
    if (!r || typeof r !== 'object') return null;
    if (typeof r.frequency !== 'string' || typeof r.dtstart !== 'string') return null;
    return {
      frequency: r.frequency,
      interval: typeof r.interval === 'number' ? r.interval : 1,
      byDay: Array.isArray(r.byDay) ? r.byDay.filter((d: unknown) => typeof d === 'number') : [],
      dtstart: r.dtstart,
      until: typeof r.until === 'string' ? r.until : null,
      time: typeof r.time === 'string' ? r.time : null,
    };
  } catch {
    return null;
  }
}

/**
 * The start and end of a row's range.
 */
export function rowRange(e: {
  start_date: string | null;
  end_date: string | null;
  date: string | null;
}): { start: string | null; end: string | null } {
  const start = e.start_date || e.date;
  const end = e.end_date;
  return { start, end };
}

/**
 * Does this row match a specific calendar date?
 *
 * This is the function that decides whether an event appears on /today,
 * /this-weekend and /events?time=week.
 */
export function matchesDate(
  e: RecencyMatchInput,
  targetDate: string,
  rangeStart?: string,
  rangeEnd?: string
): boolean {
  const { start, end } = rowRange(e);
  if (!start) return false;

  // A single-day event: it matches its own day only.
  if (!end || end === start) return start === targetDate;

  const span = daysBetween(start, end);

  // A range inside the 14-day window is a normal multi-day event.
  if (span <= MAX_UNCONFIRMED_RANGE_DAYS) {
    return targetDate >= start && targetDate <= end;
  }

  // A long range. It may only match on the days the rule fires.
  const rule = parseStoredRule(e.recurrence_pattern);
  if (!rule) {
    // No rule, so no confirmed recurrence. UNLESS a human confirmed it.
    if (e.humanConfirmed) return targetDate >= start && targetDate <= end;
    // NOT ALLOWED on a recency page. This is the hard rule.
    return false;
  }

  // The rule governs. Compute the occurrences inside the requested
  // window and see if the target date is one of them.
  const from = rangeStart || targetDate;
  const to = rangeEnd || targetDate;
  const occ = occurrencesBetween(rule, from, to);
  return occ.includes(targetDate);
}

/**
 * The recency-page filter for a set of rows.
 *
 * `dates` is the list of dates the page is showing. An event is kept when
 * it fires on at least one of them.
 */
export function filterByDates<T extends RecencyMatchInput>(
  rows: T[],
  dates: string[]
): T[] {
  if (!dates.length) return rows;
  return rows.filter((r) =>
    dates.some((d) => matchesDate(r, d, dates[0], dates[dates.length - 1]))
  );
}

/**
 * The dates a recency page covers.
 *
 *   today      -> [today]
 *   weekend    -> [saturday, sunday]
 *   week       -> the next 7 days from today
 *   month      -> the next 30 days from today
 */
export function recencyWindowDates(
  filter: string,
  now: Date
): string[] {
  /*
   * THE DATES ARE BAHRAIN'S DATES.
   *
   * Bahrain is UTC+3 and has no daylight saving. The server's clock is
   * UTC, so between 21:00 and 24:00 UTC it is already tomorrow in
   * Bahrain, and a recency page would show the wrong day.
   *
   * The repo already has `todayInBahrain()` for exactly this. This
   * function works in whole days, so it does the same shift itself and
   * then works in date arithmetic, not timestamps.
   */
  const bahrainNow = new Date(now.getTime() + 3 * 3600 * 1000);
  const todayStr = bahrainNow.toISOString().slice(0, 10);
  const today = new Date(todayStr + 'T00:00:00Z');
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  if (filter === 'today') return [todayStr];

  if (filter === 'weekend') {
    /*
     * THE BAHRAIN WEEKEND IS THURSDAY TO SATURDAY.
     *
     * Not Saturday to Sunday. In Bahrain the weekend runs Thursday
     * through Saturday, and the client-side chip has always used that
     * - while the server used Saturday to Sunday. So the same chip
     * selected a different three days on each side.
     *
     * The rule:
     *
     *   Saturday   -> the weekend that has already started: Thu-Sat
     *   Friday     -> Thu-Sat, finishing tomorrow
     *   Thursday   -> Thu-Sat, starting today
     *   Sun-Wed    -> the NEXT Thu-Sat
     */
    const dayOfWeek = today.getUTCDay(); // 0 = Sunday ... 6 = Saturday
    const start = new Date(today);

    if (dayOfWeek === 6) {
      // Saturday - the weekend is Thu-Sat and it is nearly over.
      start.setUTCDate(today.getUTCDate() - 2);
    } else if (dayOfWeek === 5) {
      // Friday - the weekend is Thu-Sat.
      start.setUTCDate(today.getUTCDate() - 1);
    } else if (dayOfWeek === 4) {
      // Thursday - the weekend starts today.
      start.setUTCDate(today.getUTCDate());
    } else {
      // Sunday to Wednesday - the next Thu-Sat.
      const daysUntilThursday = (4 - dayOfWeek + 7) % 7 || 7;
      start.setUTCDate(today.getUTCDate() + daysUntilThursday);
    }

    const saturday = new Date(start);
    saturday.setUTCDate(start.getUTCDate() + 2);
    return [iso(start), iso(saturday)];
  }

  if (filter === 'week') {
    const out: string[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setUTCDate(today.getUTCDate() + i);
      out.push(iso(d));
    }
    return out;
  }

  if (filter === 'month') {
    const out: string[] = [];
    for (let i = 0; i < 30; i++) {
      const d = new Date(today);
      d.setUTCDate(today.getUTCDate() + i);
      out.push(iso(d));
    }
    return out;
  }

  return [];
}
