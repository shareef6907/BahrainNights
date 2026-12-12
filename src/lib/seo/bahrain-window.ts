/**
 * THE BAHRAIN RECENCY WINDOWS.
 *
 * Brief Sec 5.2, verbatim:
 *
 *   "Weekend = Friday and Saturday. Therefore
 *    /things-to-do-in-bahrain-this-weekend must flip to the coming
 *    Friday-Saturday on Wednesday at 18:00 Bahrain time, so Thursday-morning
 *    searchers get the right weekend."
 *
 *   "Working week = Sunday to Thursday. /things-to-do-in-bahrain-this-week
 *    covers Sunday-Thursday and flips Saturday 18:00."
 *
 *   "Today rolls at 00:00 Asia/Bahrain, not UTC."
 *
 * WHY THIS MODULE EXISTS
 * ----------------------
 * The weekend page used to compute its window from the SERVER clock
 * (`new Date()`, `getDay()`, `getHours()`). On Vercel the server clock is
 * UTC, so for three hours every night - 00:00 to 03:00 Bahrain - the page
 * reasoned about the wrong day and could publish the wrong weekend. That
 * is brief Sec 12.5, failure mode "Timezone off-by-three", and the
 * window it produced could not be reasoned about from the date it printed.
 *
 * Every window below is computed from the BAHRAIN wall clock. Bahrain is
 * UTC+3 all year with no daylight saving, so the offset is fixed.
 *
 * THE WEEKEND WINDOW
 * ------------------
 *   Friday and Saturday  -> that weekend (it is happening now)
 *   Sunday to Thursday  -> the coming weekend (the next Friday-Saturday)
 *
 * The Saturday 18:00 / Wednesday 18:00 boundaries in brief Sec 5.2 are
 * PUBLICATION boundaries - the moment the page is rebuilt for the next
 * window - and they are implemented by the flip jobs (Sec 7, Appendix B).
 * They are not allowed to leave the page rendering a window that has
 * already ended, so the window itself is always "current or coming".
 *
 * THE WORKING WEEK WINDOW
 * -----------------------
 *   Sunday to Thursday  -> the working week containing today
 *   Friday and Saturday -> the working week that begins on the coming Sunday
 *
 * On Friday and Saturday the working week that is "containing" today has
 * already ended (it ended on Thursday), so showing it would publish a
 * page whose every event is in the past - brief Gate 2, "no past events on
 * present-tense pages". The page therefore looks ahead to the working
 * week that is about to begin. Saturday 18:00 is the flip point: it is
 * when that upcoming week is rebuilt and published, so it is correct and
 * fresh before Sunday 00:00 Bahrain.
 */

/** Bahrain is UTC+3 all year, with no daylight saving. */
export const BAHRAIN_UTC_OFFSET_HOURS = 3;

/** A calendar date in Bahrain, as "YYYY-MM-DD". */
export type BahrainDate = string;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * The current Bahrain wall clock, expressed as a Date whose UTC fields ARE
 * the Bahrain fields. Reading getUTC*() off this Date gives Bahrain local
 * time; reading getHours() off it would be UTC again, which is the bug.
 */
export function bahrainNow(now: Date = new Date()): Date {
  return new Date(now.getTime() + BAHRAIN_UTC_OFFSET_HOURS * 60 * 60 * 1000);
}

/** Today's date in Bahrain, as "YYYY-MM-DD". */
export function bahrainToday(now: Date = new Date()): BahrainDate {
  const b = bahrainNow(now);
  return `${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}`;
}

/** "2026-12-12" -> "2026-12-19" */
export function addBahrainDays(date: BahrainDate, days: number): BahrainDate {
  const [y, m, d] = date.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d) + days * 24 * 60 * 60 * 1000;
  const dt = new Date(t);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** 0 = Sunday ... 6 = Saturday. Bahrain's week starts on Sunday. */
function bahrainWeekday(date: BahrainDate): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "2026-12-12" -> "Saturday 12 December" */
export function formatBahrainDay(date: BahrainDate): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

export interface WeekendWindow {
  /** The Friday of the weekend, "YYYY-MM-DD". */
  friday: BahrainDate;
  /** The Saturday of the weekend, "YYYY-MM-DD". */
  saturday: BahrainDate;
  /** Exclusive end of the weekend, the Sunday after. */
  endExclusive: BahrainDate;
  /** True when the window is the weekend currently in progress. */
  inProgress: boolean;
}

/**
 * The weekend window for a given Bahrain day.
 *
 * Friday and Saturday belong to the weekend they are in. Sunday to
 * Thursday look forward to the coming Friday-Saturday.
 */
export function weekendWindow(today: BahrainDate): WeekendWindow {
  const wd = bahrainWeekday(today);
  let friday: BahrainDate;
  let inProgress = false;

  if (wd === 5) {
    // Friday - today starts the weekend.
    friday = today;
    inProgress = true;
  } else if (wd === 6) {
    // Saturday - the weekend started yesterday.
    friday = addBahrainDays(today, -1);
    inProgress = true;
  } else {
    // Sunday (0) to Thursday (4) - the coming Friday is 5, 4, 3, 2 or 1
    // days ahead respectively.
    friday = addBahrainDays(today, 5 - wd);
  }

  const saturday = addBahrainDays(friday, 1);
  return {
    friday,
    saturday,
    endExclusive: addBahrainDays(saturday, 1),
    inProgress,
  };
}

export interface WorkweekWindow {
  /** The Sunday that opens the working week, "YYYY-MM-DD". */
  start: BahrainDate;
  /** The Thursday that closes the working week, "YYYY-MM-DD". */
  end: BahrainDate;
  /** Exclusive end, the Friday after. */
  endExclusive: BahrainDate;
}

/**
 * The working week (Sunday to Thursday) for a given Bahrain day.
 *
 * Sunday to Thursday show the working week they are in. Friday and
 * Saturday look ahead to the working week that opens on the coming Sunday.
 */
export function workweekWindow(today: BahrainDate): WorkweekWindow {
  const wd = bahrainWeekday(today);
  // The Sunday that opens the relevant working week.
  //   Sunday(0)  -> today
  //   Monday(1)  -> 1 day back
  //   Tuesday(2) -> 2 days back
  //   Wednesday(3)-> 3 days back
  //   Thursday(4)-> 4 days back
  //   Friday(5)  -> 2 days ahead (the coming Sunday)
  //   Saturday(6)-> 1 day ahead (the coming Sunday)
  const daysToSunday = wd <= 4 ? -wd : 7 - wd;
  const start = addBahrainDays(today, daysToSunday);
  return {
    start,
    end: addBahrainDays(start, 4),
    endExclusive: addBahrainDays(start, 5),
  };
}
