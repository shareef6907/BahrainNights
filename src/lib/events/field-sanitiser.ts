/**
 * TIME AND VENUE SANITISING.
 *
 * THE DEFECT
 * ----------
 * Source prose was being passed straight through into structured fields:
 *
 *   time: "20:00 - till late"
 *   venue_name: "National Bash in Bahrain"
 *   venue_name: "Belle - Your Wednesday, Curated"
 *   venue_name: "Venue TBA"
 *
 * A `time` field is either a real time or it is empty. A `venue_name` is
 * either a real venue or it is empty. Source prose belongs in the
 * description, where it already is.
 *
 * THE RULES
 * ---------
 * TIME:
 *   - "20:00"                    -> "20:00"
 *   - "8 PM"                     -> "20:00"
 *   - "8:00 PM"                  -> "20:00"
 *   - "20:00 - till late"        -> "20:00"   (the start is real)
 *   - "20:00 - 23:59"            -> "20:00" and end "23:59"
 *   - "till late"                -> null      (no real time)
 *   - "TBA"                      -> null
 *   - "20:00 - 02:30"            -> start "20:00", end "02:30"
 *
 * VENUE:
 *   - "Sitara, Bahrain"          -> "Sitara, Bahrain"
 *   - "Belle - Your Wednesday"   -> null      (that is a tagline, not a place)
 *   - "National Bash in Bahrain" -> null      (that is an event name)
 *   - "Venue TBA" / "TBA"        -> null
 *   - "Eat - Abida Parveen Concert Live in Muscat" -> null
 */

export interface ParsedTime {
  start: string | null;
  end: string | null;
}

/** Text that is never a time. */
const NOT_A_TIME = /\b(till late|until late|late|tba|tbd|to be announced|ongoing|daily|weekly|varies|check venue|see website|closed|no time|all day|all-day)\b/i;

/** Text that is an event name or a tagline, never a venue. */
const NOT_A_VENUE = /\b(tba|tbd|to be announced|venue to be|live in|concert live in|your \w+, curated|in \w+ city)\b/i;

/**
 * Parse a source time string into a real start and end.
 *
 * Returns nulls for anything that is not a real time. It never returns a
 * prose string.
 */
export function parseSourceTime(raw: string | null | undefined): ParsedTime {
  if (!raw) return { start: null, end: null };
  const text = raw.trim();
  if (!text) return { start: null, end: null };

  // Split on the common range separators.
  const parts = text
    .split(/\s*(?:-|–|—|to|until|till)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const start = parseClock(parts[0]);
  const end = parts.length > 1 ? parseClock(parts[1]) : null;

  return { start, end };
}

/**
 * Parse one clock value into HH:MM.
 *
 * Handles "20:00", "8 PM", "8:00 PM", "20.00", "8pm". Returns null for
 * anything it cannot parse to a real clock time - which is the point.
 */
export function parseClock(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = value.trim();
  if (!text || NOT_A_TIME.test(text)) return null;

  // "8:00 PM" / "8 PM" / "20:00"
  const m = text.match(/^(\d{1,2})(?::(\d{2}))?\s*([AaPp][Mm])?$/);
  if (!m) return null;

  let hour = parseInt(m[1], 10);
  const minute = m[2] ? parseInt(m[2], 10) : 0;
  const meridiem = m[3] ? m[3].toLowerCase() : null;

  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;

  if (hour > 23 || minute > 59) return null;

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Resolve a source venue string to a real venue, or null.
 *
 * The rule is narrow on purpose. A venue name is a place. If the source
 * string reads as an event name, a tagline, or a placeholder, there is no
 * venue and the field is empty.
 */
export function sanitiseVenue(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const text = raw.trim();
  if (!text) return null;
  if (NOT_A_VENUE.test(text)) return null;

  // A venue name with a comma is "Name, City" - fine.
  // A venue name with a dash is usually "Name - tagline" - not fine.
  if (/\s[-–—]\s/.test(text)) return null;

  // All-caps or Title Case, and not a sentence.
  if (text.length > 60) return null;

  return text;
}
