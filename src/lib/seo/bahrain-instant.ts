/**
 * THE BAHRAIN INSTANT, AS PUBLISHED.
 *
 * WHY THIS EXISTS
 * ---------------
 * The database stores `starts_at` and `end_at` as `timestamptz`. PostgREST
 * returns them in UTC with a `+00:00` offset:
 *
 *     "2026-12-11T09:00:00+00:00"
 *
 * When that string is published into JSON-LD as-is, every `startDate` and
 * `endDate` on the site carries `+00:00`. Measured on 2026-12-11:
 *
 *     /events   20 datetimes, all "+00:00"
 *     /events/today (a 307 to /events)  the same 20
 *     40 datetimes without the Bahrain offset
 *
 * Brief Sec 9 rule 1 requires ISO 8601 **with the +03:00 offset**. The
 * instant is correct; only the offset is wrong. Bahrain is UTC+3 all year
 * with no daylight saving, so the conversion is a fixed +3 hours and the
 * wall-clock reading is unambiguous.
 *
 * WHY IT IS NOT A COSMETIC CHANGE
 * -------------------------------
 * `2026-12-11T09:00:00+00:00` and `2026-12-11T12:00:00+03:00` are the SAME
 * instant. Google reads the offset to know what the local time is; a
 * consumer reading "+00:00" sees 09:00 and believes a Bahrain event starts
 * at nine in the morning. The published value must say 12:00 +03:00.
 *
 * THE RULE THAT MATTERS MOST: NO TIME IS INVENTED
 * ------------------------------------------------
 * A row whose source states NO time must publish a DATE, not a time. The
 * 2026-12-11 measurement found three rows (Raffah Media Festival, National
 * Day Festival, Celebrate Bahrain Closing Festivities) whose `starts_at`
 * had been defaulted to midnight-by-arithmetic, and the site published
 * `T19:00:00` / `T23:59:00` for them - times no source states.
 *
 * `bahrainInstantOrNull` therefore returns null for a row with no stated
 * time, so the caller can omit the field entirely (brief Sec 9 rule 4:
 * omit the field rather than guess it) instead of publishing a default.
 */

/** Bahrain is UTC+3 all year, with no daylight saving. */
export const BAHRAIN_UTC_OFFSET_HOURS = 3;

/**
 * The instant as Bahrain wall-clock time with the +03:00 offset.
 *
 * "2026-12-11T09:00:00+00:00" -> "2026-12-11T12:00:00+03:00"
 *
 * Returns null when the input is absent or unparseable, so the caller
 * omits the field rather than publishing something invented.
 */
export function toBahrainInstant(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const shifted = new Date(ms + BAHRAIN_UTC_OFFSET_HOURS * 3600 * 1000);
  // The shifted value is read in UTC fields, which ARE Bahrain wall clock.
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return (
    `${shifted.getUTCFullYear()}-${p(shifted.getUTCMonth() + 1)}-${p(shifted.getUTCDate())}` +
    `T${p(shifted.getUTCHours())}:${p(shifted.getUTCMinutes())}:${p(shifted.getUTCSeconds())}` +
    `+03:00`
  );
}

/**
 * The published start/end for a row, or null when the source states no time.
 *
 * `hasRealTime` is the caller's judgement that the row carries a source
 * time at all. When it does not, BOTH fields are null: the page then shows
 * the date alone and the schema carries a date, which is what the brief
 * requires for an event whose time was never confirmed.
 */
export function publishedEventTimes(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  hasRealTime: boolean
): { startDate: string | null; endDate: string | null } {
  if (!hasRealTime) return { startDate: null, endDate: null };
  return { startDate: toBahrainInstant(startsAt), endDate: toBahrainInstant(endsAt) };
}
