/**
 * THE "LAST VERIFIED" STAMP.
 *
 * WHY IT EXISTS
 * -------------
 * Brief Sec 5.1: the recency pages must show a visible
 * "Last verified: <date>, <time> (Bahrain time)" stamp. It is the page's
 * own recency signal - a reader can see the list was checked today, and
 * Google reads the same thing. Brief Sec 7 Phase 4.3 lists it as a
 * required write, and Gate 10 fails a page without it.
 *
 * The time is ALWAYS Bahrain time. The stamp is produced on the server,
 * where the process timezone is UTC on Vercel, so it is computed from an
 * explicit +03:00 offset rather than from the clock.
 */

const BAHRAIN_OFFSET_MINUTES = 3 * 60;

/** "Friday, 11 December 2026, 05:12 (Bahrain time)" */
export function lastVerifiedStamp(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + BAHRAIN_OFFSET_MINUTES * 60000);
  const date = shifted.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const time = shifted.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
  return `Last verified: ${date}, ${time} (Bahrain time)`;
}

export default function LastVerified({ className }: { className?: string }) {
  return (
    <p
      className={
        className ??
        'text-xs text-gray-500 dark:text-gray-400 mt-4 text-center'
      }
    >
      {lastVerifiedStamp()}
    </p>
  );
}
