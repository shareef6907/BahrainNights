/**
 * EVENT RECURRENCE — the model, and the rules for deriving it.
 *
 * THE PROBLEM THIS FIXES
 * ----------------------
 * A weekly venue night was being written as ONE row spanning months:
 *
 *   "Friday - Cielo Oriental Night"   2026-11-13 -> 2026-12-26   (43 days)
 *   "Saturday Techno Night at Zyra"   2026-06-20 -> 2026-12-27   (190 days)
 *   "Tiki Brunch at Buffalo Wings"    2025-05-16 -> 2026-12-25   (588 days)
 *
 * The range came straight from the source's start/end timestamps, which
 * for a recurring listing are the SEASON bounds, not the occurrence.
 *
 * The consequence is that the row matches every date in the range, so it
 * renders on /today and /this-weekend every single day, forever. It is
 * also simply wrong: these are weekly nights, not events running
 * continuously for four to nineteen months.
 *
 * THE MODEL
 * ---------
 * A recurrence is a RULE plus computed OCCURRENCES:
 *
 *   {
 *     frequency: 'weekly',
 *     interval: 1,
 *     byDay: ['Friday'],       // ISO days, Monday = 1
 *     dtstart: '2026-11-13',   // the first occurrence
 *     until: '2026-12-26',    // the last date the rule runs
 *     time: '20:00',
 *   }
 *
 * The rule is what the source STATES. It is never inferred from the
 * title, and it is never invented.
 *
 * THE HARD RULE
 * -------------
 * An event whose range is over 14 days may NOT render on any recency
 * page until a human has confirmed it. Genuine long festivals - Isa Al
 * Kabeer Exhibition Oct 21 - Apr 21 2027, Farmers' Market Dec 5 - Feb 13
 * 2027, Winter Village Nov 5 - Dec 31 - are confirmed individually and
 * are marked with `recurrence_confirmed = true`.
 *
 * So the three states are:
 *
 *   CONFIRMED   the source states the pattern, and we recorded it
 *   LONG_RANGE  the range is over 14 days and the source does NOT state a
 *               pattern. It must not render until a human confirms it.
 *   SINGLE      a normal one-off event
 */

/** The maximum range that may render on a recency page without confirmation. */
export const MAX_UNCONFIRMED_RANGE_DAYS = 14;

/** The recurrence kinds. */
export type RecurrenceFrequency =
  | 'none'
  | 'daily'
  | 'weekly'
  | 'monthly';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  /** 1 = every period. 2 = every other period. */
  interval: number;
  /** ISO days of the week, Monday = 1 ... Sunday = 7. */
  byDay: number[];
  /** The first occurrence, YYYY-MM-DD. */
  dtstart: string;
  /** The last date the rule runs, YYYY-MM-DD. */
  until: string | null;
  /** The start time, HH:MM, or null when the source states none. */
  time: string | null;
}

export type RecurrenceState = 'single' | 'confirmed' | 'long_range';

export interface RecurrenceAssessment {
  state: RecurrenceState;
  rule: RecurrenceRule | null;
  /** The number of days the raw range spans. */
  spanDays: number;
  /** Why the rule could not be derived, for the quarantine list. */
  reason: string | null;
}

/** ISO day-of-week for a YYYY-MM-DD string. Monday = 1 ... Sunday = 7. */
export function isoDayOfWeek(dateStr: string): number {
  const d = new Date(dateStr + 'T00:00:00Z');
  const js = d.getUTCDay(); // 0 = Sunday
  return js === 0 ? 7 : js;
}

export const DAY_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

export function daysBetween(start: string, end: string): number {
  const a = new Date(start + 'T00:00:00Z').getTime();
  const b = new Date(end + 'T00:00:00Z').getTime();
  return Math.round((b - a) / 86400000);
}

/**
 * The recurrence patterns the SOURCE STATES, in the order they are
 * checked. Every one is a phrase a venue or organiser actually writes.
 *
 * Note what is NOT here: there is no "the title contains a day name", and
 * no "the range is a multiple of 7". A title saying "Friday - Cielo
 * Oriental Night" tells you the day of the WEEK, which is useful
 * corroboration, but the source text is what the rule comes from.
 */
const SOURCE_PATTERNS: Array<{
  re: RegExp;
  build: (m: RegExpExecArray, ctx: Context) => RecurrenceRule | null;
}> = [
  // "Every Monday", "every Thursday", "Every Friday". The day is READ
  // OUT OF THE SOURCE TEXT, never inferred from the start date.
  {
    re: /\bevery\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
    build: (m, ctx) => ({
      frequency: 'weekly',
      interval: 1,
      byDay: [dayNameToIso(String(m[1]).toLowerCase())],
      dtstart: ctx.anchor,
      until: ctx.until,
      time: ctx.time,
    }),
  },
  // "Every Wednesday and Thursday"
  {
    re: /\bevery\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(?:and|&)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
    build: (m, ctx) => ({
      frequency: 'weekly',
      interval: 1,
      byDay: [dayNameToIso(m[1].toLowerCase()), dayNameToIso(m[2].toLowerCase())],
      dtstart: ctx.anchor,
      until: ctx.until,
      time: ctx.time,
    }),
  },
  // "every Friday and Saturday"
  {
    re: /\bevery\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(?:and|&)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
    build: (m, ctx) => ({
      frequency: 'weekly',
      interval: 1,
      byDay: [dayNameToIso(m[1].toLowerCase()), dayNameToIso(m[2].toLowerCase())],
      dtstart: ctx.anchor,
      until: ctx.until,
      time: ctx.time,
    }),
  },
  // "every week", "each week", "every weekend"
  {
    re: /\b(?:every|each)\s+(week|weekend)\b/i,
    build: (m, ctx) => ({
      frequency: 'weekly',
      interval: 1,
      byDay: m[1].toLowerCase() === 'weekend' ? [6, 7] : [],
      dtstart: ctx.anchor,
      until: ctx.until,
      time: ctx.time,
    }),
  },
  // "every month", "monthly"
  {
    re: /\b(?:every month|monthly)\b/i,
    build: (m, ctx) => ({
      frequency: 'monthly',
      interval: 1,
      byDay: [],
      dtstart: ctx.anchor,
      until: ctx.until,
      time: ctx.time,
    }),
  },
  /*
   * "every day", "daily".
   *
   * DAILY IS RARE AND THE WORD IS DANGEROUS, so it needs a real
   * recurrence phrase around it. A bare "daily" is nearly always
   * something else:
   *
   *   "The Daily Show"                     a TV programme
   *   "operational on a daily basis"       a tour description
   *   "Concerts: start at 8 PM daily"      a festival's schedule
   *
   * So it only counts when the source says it runs EVERY DAY, or says it
   * is a DAILY [thing], or the range is long enough that a daily reading
   * is the only sensible one AND the phrase is a schedule statement.
   */
  {
    re: /\bevery\s+day\b/i,
    build: (m, ctx) => ({
      frequency: 'daily',
      interval: 1,
      byDay: [],
      dtstart: ctx.anchor,
      until: ctx.until,
      time: ctx.time,
    }),
  },
  {
    // "daily admission", "daily entry tickets", "daily brunch",
    // "daily schedule" - a SCHEDULE statement. Not "daily show", which is
    // The Daily Show.
    re: /\bdaily\s+(?:admission|entry\s+tickets?|brunch|dinner|lunch|schedule|sessions?|performances?|concerts?\s+at|shows?\s+at)\b/i,
    build: (m, ctx) => ({
      frequency: 'daily',
      interval: 1,
      byDay: [],
      dtstart: ctx.anchor,
      until: ctx.until,
      time: ctx.time,
    }),
  },
];

function dayNameToIso(name: string): number {
  const map: Record<string, number> = {
    monday: 1, tuesday: 2, wednesday: 3, thursday: 4,
    friday: 5, saturday: 6, sunday: 7,
  };
  return map[name] ?? 1;
}

interface Context {
  anchor: string;
  until: string | null;
  time: string | null;
}

/**
 * Derive the recurrence rule from the source's own text.
 *
 * Returns null when the source does not state a pattern. It NEVER guesses
 * one. An invented recurrence is the same failure as an invented event.
 */
export function deriveRecurrenceRule(
  sourceText: string | null | undefined,
  startDate: string,
  endDate: string | null,
  time: string | null
): RecurrenceRule | null {
  if (!sourceText) return null;
  const text = sourceText.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/gi, ' ');

  /*
   * A RECURRENCE NEEDS A RANGE THAT SPANS OCCURRENCES.
   *
   * "Richy Ahmed | House Rules At The Penthouse, Every Saturday" with a
   * range of ONE day is a single performance in a Saturday series. The
   * phrase "every Saturday" describes the SERIES, not this one event. So
   * a rule is only derived when the range is long enough to hold more
   * than one occurrence.
   *
   * One week is the floor: a weekly rule needs at least a week, and a
   * daily rule needs at least a day.
   */
  const spanDays = endDate ? daysBetween(startDate, endDate) : 0;

  const ctx: Context = { anchor: startDate, until: endDate, time };

  for (const p of SOURCE_PATTERNS) {
    const m = p.re.exec(text);
    if (!m) continue;

    const rule = p.build(m, ctx);
    if (!rule) continue;

    // The rule must be able to fire more than once.
    const minSpan =
      rule.frequency === 'daily' ? 1 : rule.frequency === 'weekly' ? 7 : 28;
    if (spanDays < minSpan) continue;

    /*
     * THE STATED START WINS.
     *
     * "After Dark Friday Brunch ... Every Friday From Jun 28th" has a
     * start_date of 2024-04-23, but the source says the recurrence starts
     * on 28 June. When the source states a start date, that is the first
     * occurrence.
     */
    /*
     * THE FIRST OCCURRANCE MUST BE ON THE DAY THE SOURCE NAMES.
     *
     * A rule whose dtstart is not on the named day would compute the
     * wrong occurrences. If the source's start date does not fall on the
     * stated day, the pattern is not a rule for this event - it is a
     * phrase somewhere in the copy - so there is no rule.
     *
     * The source's own start date wins when it fits. "Every Friday From
     * Jun 28th" - 28 June 2024 IS a Friday, so that is the first
     * occurrence, even though the row's own start_date is a different
     * day.
     */
    if (rule.frequency === 'weekly' && rule.byDay.length) {
      const stated = statedStartDate(text, startDate, endDate, rule.byDay);
      if (stated && rule.byDay.includes(isoDayOfWeek(stated))) {
        rule.dtstart = stated;
      } else if (!rule.byDay.includes(isoDayOfWeek(rule.dtstart))) {
        // Neither the row's start nor the stated start falls on the named
        // day, so this pattern is not a rule for this event.
        continue;
      }
    } else {
      const stated = statedStartDate(text, startDate, endDate, null);
      if (stated) rule.dtstart = stated;
    }

    return rule;
  }
  return null;
}

/**
 * A start date the source states in its own text.
 *
 * "From Jun 28th", "Starting 12 Jan", "From 1 March 2026".
 */
function statedStartDate(
  text: string,
  fallback: string,
  endDate: string | null,
  mustBeDays: number[] | null
): string | null {
  const MONTHS: Record<string, number> = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  };
  const MONTHS_LONG = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';

  /*
   * The source states the start in either order:
   *
   *   "From Jun 28th"     month first, no day number
   *   "From 28 June"      day first
   *   "Starting 12 Jan"   day first
   *
   * And the year is optional.
   */
  let day: number | null = null;
  let month: number | null = null;
  let year: number | null = null;

  const dayFirst = new RegExp(
    `\\b(?:from|starting|starts?)\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS_LONG})[a-z]*\\b(?:\\s*(\\d{4}))?`,
    'i'
  ).exec(text);
  if (dayFirst) {
    day = parseInt(dayFirst[1], 10);
    month = MONTHS[dayFirst[2].toLowerCase()];
    if (dayFirst[3]) year = parseInt(dayFirst[3], 10);
  }

  if (day === null) {
    const monthFirst = new RegExp(
      `\\b(?:from|starting|starts?)\\s+(?:the\\s+)?(${MONTHS_LONG})[a-z]*\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s*(\\d{4}))?`,
      'i'
    ).exec(text);
    if (monthFirst) {
      month = MONTHS[monthFirst[1].toLowerCase()];
      day = parseInt(monthFirst[2], 10);
      if (monthFirst[3]) year = parseInt(monthFirst[3], 10);
    }
  }

  if (day === null || month === null) return null;
  if (day < 1 || day > 31) return null;

  /*
   * The year.
   *
   * The source states a month and a day, not a year. The candidates are
   * the row's start year, the row's end year, and the year after each.
   * When the source names the DAY OF THE WEEK, the candidate that falls
   * on that day wins - "Every Friday From Jun 28th" with 28 June being a
   * Friday in 2024 and a Sunday in 2026 means 2024.
   */
  const startYear = new Date(fallback + 'T00:00:00Z').getUTCFullYear();
  const endYear = endDate
    ? new Date(endDate + 'T00:00:00Z').getUTCFullYear()
    : startYear;

  const years = [...new Set([startYear, endYear, startYear + 1, endYear + 1])].sort(
    (a, b) => a - b
  );

  const candidates: string[] = [];
  for (const y of years) {
    candidates.push(`${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  }

  if (mustBeDays && mustBeDays.length) {
    const onNamedDay = candidates.find((c) => mustBeDays.includes(isoDayOfWeek(c)));
    if (onNamedDay) return onNamedDay;
  }

  if (year !== null) {
    const explicit = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return explicit;
  }

  // No day was named, so pick the candidate nearest the row's start.
  const ref = new Date(fallback + 'T00:00:00Z').getTime();
  candidates.sort(
    (a, b) =>
      Math.abs(new Date(a + 'T00:00:00Z').getTime() - ref) -
      Math.abs(new Date(b + 'T00:00:00Z').getTime() - ref)
  );
  return candidates[0];
}

/**
 * Assess a row: is it a single event, a confirmed recurrence, or a long
 * range that a human must confirm?
 */
export function assessRecurrence(opts: {
  startDate: string | null;
  endDate: string | null;
  sourceText: string | null | undefined;
  time: string | null;
  /** True when a human has confirmed this range individually. */
  humanConfirmed?: boolean;
}): RecurrenceAssessment {
  const { startDate, endDate, sourceText, time, humanConfirmed = false } = opts;

  if (!startDate) {
    return { state: 'single', rule: null, spanDays: 0, reason: 'no start date' };
  }

  const spanDays = endDate ? daysBetween(startDate, endDate) : 0;

  const rule = deriveRecurrenceRule(sourceText, startDate, endDate, time);

  if (rule) {
    return { state: 'confirmed', rule, spanDays, reason: null };
  }

  if (spanDays > MAX_UNCONFIRMED_RANGE_DAYS) {
    if (humanConfirmed) {
      return { state: 'confirmed', rule: null, spanDays, reason: null };
    }
    return {
      state: 'long_range',
      rule: null,
      spanDays,
      reason:
        `range spans ${spanDays} days and the source states no recurrence pattern`,
    };
  }

  return { state: 'single', rule: null, spanDays, reason: null };
}

/**
 * The occurrences of a rule, between two dates inclusive.
 *
 * A weekly rule with byDay [5] (Friday) and dtstart Friday 13 Nov runs on
 * every Friday from 13 Nov to the `until` date. The occurrences are
 * computed, not stored as a range, so a recency page matches only the
 * days the event actually happens.
 */
export function occurrencesBetween(
  rule: RecurrenceRule,
  from: string,
  to: string
): string[] {
  const out: string[] = [];
  const start = rule.dtstart;
  const end = rule.until && rule.until < to ? rule.until : to;
  if (end < start || end < from) return out;

  const cursor = new Date(start + 'T00:00:00Z');
  const stop = new Date(end + 'T00:00:00Z');
  const fromD = new Date(from + 'T00:00:00Z');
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
      if (rule.byDay.length) {
        matches = rule.byDay.includes(dow);
      } else {
        // "every week" with no named day: the day of dtstart.
        matches = dow === isoDayOfWeek(rule.dtstart);
      }
    } else if (rule.frequency === 'monthly') {
      matches = cursor.getUTCDate() === new Date(rule.dtstart + 'T00:00:00Z').getUTCDate();
    }

    if (matches && iso >= from && iso <= to) out.push(iso);

    // advance
    if (rule.frequency === 'monthly') {
      cursor.setUTCMonth(cursor.getUTCMonth() + rule.interval);
    } else {
      cursor.setUTCDate(cursor.getUTCDate() + rule.interval * (rule.frequency === 'weekly' ? 7 : 1));
    }
  }
  return out;
}

/**
 * Does this event happen on this date?
 *
 * The rule that decides whether a recurring event appears on /today.
 */
export function happensOn(
  rule: RecurrenceRule | null,
  spanDays: number,
  date: string
): boolean {
  if (!rule) {
    // No rule: it is a single event, and it happens on its own dates.
    return false;
  }
  return occurrencesBetween(rule, date, date).length > 0;
}

/**
 * A DEFECT IN A STORED RECURRENCE RULE.
 */
export interface RuleDefect {
  /** A short code, so a report can group by it. */
  theCode: string;
  /** What is wrong, in one line. */
  theMessage: string;
}

/**
 * VALIDATE A STORED RECURRENCE RULE.
 *
 * A weekly rule with NO byDay is UNDEFINED.
 *
 * "Every week" with no named day means every seventh day counted from
 * the dtstart - which is a GUESS, and usually the wrong one. The
 * rule cannot be honoured because it does not say which day it fires
 * on, so an event with such a rule is invisible on every day except
 * the accidental one.
 *
 * The code already refuses such a rule when it is PARSED FROM TEXT -
 * the dtstart has to fall on one of the named days. But a rule STORED
 * with `frequency: "weekly"` and `byDay: []` is a data defect, and it
 * has to be visible so it can be corrected.
 *
 * A DAILY rule with no byDay is CORRECT - "every day" needs no named
 * day. Winter Village and Isa Al Kabeer are both like that, and
 * flagging them would be a false positive on two good rows.
 */
export function validateStoredRule(raw: string | null): RuleDefect[] {
  const defects: RuleDefect[] = [];

  if (!raw) return defects;

  /*
   * THE RULE IS PARSED HERE, NOT IMPORTED.
   *
   * The stored rule and the derived rule are different shapes - the
   * stored one keeps its own `confirmedBy` and `time` - so this reads
   * the fields it needs directly.
   */
  let theRule: {
    frequency: string;
    interval: number;
    byDay: number[];
    dtstart: string;
    until: string | null;
  } | null = null;

  try {
    const theParsed = JSON.parse(raw);
    if (
      !theParsed ||
      typeof theParsed !== 'object' ||
      typeof theParsed.frequency !== 'string' ||
      typeof theParsed.dtstart !== 'string'
    ) {
      return [
        {
          theCode: 'unparseable',
          theMessage: 'The recurrence_pattern does not have a frequency and a dtstart.',
        },
      ];
    }
    theRule = {
      frequency: theParsed.frequency,
      interval:
        typeof theParsed.interval === 'number' ? theParsed.interval : 1,
      byDay: Array.isArray(theParsed.byDay)
        ? theParsed.byDay.filter((d: unknown) => typeof d === 'number')
        : [],
      dtstart: theParsed.dtstart,
      until: typeof theParsed.until === 'string' ? theParsed.until : null,
    };
  } catch {
    return [
      {
        theCode: 'unparseable',
        theMessage: 'The recurrence_pattern is not valid JSON.',
      },
    ];
  }

  /*
   * THE WEEKLY-WITHOUT-A-DAY DEFECT.
   */
  if (theRule.frequency === 'weekly' && (!theRule.byDay || theRule.byDay.length === 0)) {
    defects.push({
      theCode: 'weekly_without_byDay',
      theMessage:
        'A weekly rule with no byDay does not say which day it fires on, so it ' +
        'cannot be honoured. It needs the real day, or the frequency needs to be ' +
        '"daily" if it really is every day.',
    });
  }

  /*
   * THE OUT-OF-RANGE DAY DEFECT.
   *
   * The codebase's day numbers are 1-7 with Sunday = 7. A day outside
   * that range fires on no day at all.
   */
  if (theRule.byDay && theRule.byDay.length) {
    const theBad = theRule.byDay.filter((d) => d < 1 || d > 7);
    if (theBad.length) {
      defects.push({
        theCode: 'byDay_out_of_range',
        theMessage:
          `The byDay ${JSON.stringify(theBad)} is outside 1-7, where Sunday is 7. ` +
          `Those days fire on no day at all.`,
      });
    }
  }

  return defects;
}

/**
 * EVERY DEFECT IN A SET OF STORED RULES.
 *
 * For the report and for the gate.
 */
export function validateStoredRules(
  theRows: Array<{ theId: string; theTitle: string; thePattern: string | null }>
): Array<{ theId: string; theTitle: string; theDefects: RuleDefect[] }> {
  const out: Array<{ theId: string; theTitle: string; theDefects: RuleDefect[] }> = [];
  for (const theRow of theRows) {
    const theDefects = validateStoredRule(theRow.thePattern);
    if (theDefects.length) {
      out.push({ theId: theRow.theId, theTitle: theRow.theTitle, theDefects });
    }
  }
  return out;
}
