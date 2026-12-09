/**
 * THE BAHRAIN CALENDAR SCRAPER — shared core.
 *
 * Source: https://www.bahrain.com/en/bahrain-calendar  (Bahrain Tourism & Exhibitions Board)
 *
 * WHY THE ICS ENDPOINT IS THE SOURCE OF TRUTH
 * --------------------------------------------
 * The listing page shows a date in a `date-range-wrapper` (three spans: month,
 * day, year) and the detail page adds a `status-time-wrapper` with the wall
 * clock. But that listing date is NOT the full story. For "National Day
 * Festival" the card says "Dec 17" and the detail page says "Dec 17" — yet the
 * ICS file the site itself offers for download says
 *
 *     dates=20261216T210000Z/20261217T205900Z
 *
 * which is 2026-12-17 00:00 → 2026-12-17 23:59 in Bahrain. A multi-day
 * event is flattened to a single card date on the listing. So:
 *
 *   - The LISTING gives us the set of events, titles, venues, images, categories.
 *   - The ICS gives us the authoritative START and END, in UTC, to the second.
 *
 * Both are read, and the ICS wins on dates. That is the only way "our date is
 * 100% identical to Bahrain Calendar's" can actually hold.
 *
 * TIMEZONE DISCIPLINE (the whole point of this phase)
 * ---------------------------------------------------
 * Bahrain is UTC+03:00, fixed, no DST. Every timestamp here is built with an
 * EXPLICIT +03:00 offset or converted from UTC with an explicit zone. Nothing
 * here ever calls `new Date("2026-12-04")` and hopes for the best — that
 * parses as UTC midnight and renders as 3 December in a UTC+3 display.
 *
 * The raw source strings are stored verbatim in `raw_date_text` / `raw_time_text`
 * (and their end counterparts). That is the audit trail: if a future run
 * disagrees with a past run, the raw strings say which one was right.
 *
 * USED BY:
 *   src/app/api/cron/bahrain-calendar/route.ts  (the scheduled run)
 *   scripts/sync-bahrain-calendar.ts             (the CLI: dry runs, the parity gate)
 */

import { classifyEvent, CATEGORY_ALIASES, KNOWN_EVENT_CATEGORIES } from '@/lib/events/category';
import { isImageBytes } from '@/lib/images/image-type';

export const SOURCE_BASE = 'https://www.bahrain.com';
export const LISTING_API = `${SOURCE_BASE}/api/dynamicloading/allevents`;
export const ICS_API = `${SOURCE_BASE}/en/Category/getICSFile`;
export const CATEGORY_ID = 6; // the calendar category
export const LANGUAGE_ID = 1; // English

/**
 * RATE LIMIT: 1 request per 2 seconds, per the brief. The listing pages and
 * every detail page go through the same delay, so a full run is slow on
 * purpose. Politeness to a government tourism site is not optional.
 */
export const REQUEST_DELAY_MS = 2000;
export const USER_AGENT =
  'Mozilla/5.0 (compatible; BahrainNightsBot/1.0; +https://www.bahrainnights.com/)';

export const BAHRAIN_TZ = 'Asia/Bahrain';
export const BAHRAIN_OFFSET = '+03:00';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One polite request. Rate-limited. Returns null instead of throwing. */
export async function politeFetch(url: string, init: RequestInit = {}): Promise<Response | null> {
  await sleep(REQUEST_DELAY_MS);
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/json,*/*',
        ...(init.headers || {}),
      },
    } as RequestInit);
    return res;
  } catch {
    return null;
  }
}

/**
 * HTML entities, the way the listing really emits them.
 *
 * The numeric forms matter: the source emits `&#x2019;` for a right single
 * quote and `&#x2018;` for a left one, and those are the characters that
 * appear in almost every event title on the calendar. A decoder that only
 * knows `&amp;` and `&rsquo;` leaves `&#x2019;` sitting in the title text
 * and, worse, in the slug.
 */
export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeFromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeFromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&ldquo;/g, '"')
    .replace(/&rdquo;/g, '"')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&hellip;/g, '…')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/** A code point that is not a valid character must not crash the scrape. */
function safeFromCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

export function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/** MONTH NAME -> number. The site uses English month abbreviations. */
export const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

/**
 * Build a YYYY-MM-DD calendar date in Bahrain from a wall-clock date.
 * The month/day/year come from the listing spans, which are ALREADY Bahrain
 * wall-clock values — they are not UTC and must not be converted.
 */
export function bahrainCalendarDate(month: string, day: string, year: string): string | null {
  const m = MONTHS[month.trim().toLowerCase()];
  const d = Number(day.trim());
  const y = Number(year.trim());
  if (!m || !Number.isFinite(d) || !Number.isFinite(y) || y < 2000 || y > 2100) return null;
  if (d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Parse an ICS-style UTC stamp ("20261204T090000Z") into an instant.
 * These are real UTC instants from the source — the source stores Bahrain
 * wall-clock time as UTC-shifted values, and the site renders them in Bahrain.
 */
export function parseIcsInstant(value: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const dt = new Date(
    Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s))
  );
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/** Format an instant as a Bahrain WALL-CLOCK "HH:MM", with an explicit zone. */
export function bahrainWallClock(instant: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: BAHRAIN_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(instant);
}

/** Format an instant as a Bahrain CALENDAR date "YYYY-MM-DD", with an explicit zone. */
export function bahrainCalendarDateFromInstant(instant: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BAHRAIN_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

/** The source's own time text, e.g. "12:00 PM - 10:00 PM". Kept VERBATIM. */
export function rawTimeTextFromDetail(html: string): string | null {
  const m = /<div class="status-time-wrapper">[\s\S]*?<h6[^>]*>([\s\S]*?)<\/h6>/i.exec(html);
  if (!m) return null;
  const t = stripTags(m[1]);
  return t || null;
}

/**
 * The listing card's own date spans.
 *
 * A card can carry ONE date-range-wrapper (a single-day event) or TWO (a
 * multi-day run: "Dec 01 2026" → "Dec 30 2026"). 11 of the 19 current
 * Bahrain Calendar events are multi-day, so the second block is not an edge
 * case — it is most of the listing.
 *
 * The values are ALREADY Bahrain wall-clock dates. They are never converted.
 */
export function listingDateSpans(cardHtml: string): {
  start: { month: string; day: string; year: string };
  end: { month: string; day: string; year: string } | null;
} | null {
  const blocks = [...cardHtml.matchAll(/<div class="date-range-wrapper">([\s\S]*?)<\/div>/gi)];
  const parsed = blocks
    .map((b) => [...b[1].matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((x) => stripTags(x[1])))
    .filter((s) => s.length >= 3)
    .map((s) => ({ month: s[0], day: s[1], year: s[2] }));
  if (parsed.length === 0) return null;
  return { start: parsed[0], end: parsed.length > 1 ? parsed[1] : null };
}

/** The listing card's own time text, when present. */
export function listingTimeText(cardHtml: string): string | null {
  const m = /<div class="status-time-wrapper">[\s\S]*?<h6[^>]*>([\s\S]*?)<\/h6>/i.exec(cardHtml);
  if (!m) return null;
  const t = stripTags(m[1]);
  return t || null;
}

export interface ListingEvent {
  slug: string;
  title: string;
  venue: string | null;
  category: string | null;
  image: string | null;
  /** WHICH source supplied the image: 'flyer' | 'og:image' | null. */
  imageSource: 'flyer' | 'og:image' | null;
  bookingUrl: string | null;
  listingMonth: string;
  listingDay: string;
  listingYear: string;
  /** The card's own END date, when the card is a multi-day run. */
  listingEndDateText: string | null;
  listingDateText: string;
  listingTimeText: string | null;
}

export interface IcsInfo {
  startInstant: Date;
  endInstant: Date;
  rawStart: string;
  rawEnd: string;
  title: string | null;
  location: string | null;
  details: string | null;
  sourceUrl: string;
}

/** Pull every event card out of one listing page's HTML fragment. */
export function parseListingCards(itemsHtml: string): ListingEvent[] {
  const out: ListingEvent[] = [];
  const anchorRe = /<a href="([a-z0-9-]+)" class="[^"]*whats-happening-link[^"]*"[^>]*>/gi;
  const anchors = [...itemsHtml.matchAll(anchorRe)];
  for (let i = 0; i < anchors.length; i++) {
    const slug = anchors[i][1];
    const start = anchors[i].index!;
    const end = i + 1 < anchors.length ? anchors[i + 1].index! : itemsHtml.length;
    const card = itemsHtml.slice(start, end);

    const titleM = /<h4[^>]*>([\s\S]*?)<\/h4>/i.exec(card);
    const title = titleM ? stripTags(titleM[1]) : '';
    if (!title) continue;

    const venueM = /<h5[^>]*>([\s\S]*?)<\/h5>/i.exec(card);
    const categoryM = /<span class="common-hover-subtitle[^"]*"[^>]*>([\s\S]*?)<\/span>/i.exec(card);
    const imageM = /<img[^>]+src="([^"]+)"/i.exec(card);
    const bookingM = /<a[^>]+href="([^"]+)"[^>]*class="[^"]*primary-btn[^"]*"/i.exec(card);

    const date = listingDateSpans(card);
    if (!date) continue;

    out.push({
      slug,
      title,
      venue: venueM ? stripTags(venueM[1]) || null : null,
      category: categoryM ? stripTags(categoryM[1]) || null : null,
      image: imageM ? decodeEntities(imageM[1]) : null,
      imageSource: null,
      bookingUrl: bookingM ? decodeEntities(bookingM[1]) : null,
      listingMonth: date.start.month,
      listingDay: date.start.day,
      listingYear: date.start.year,
      listingEndDateText: date.end ? `${date.end.month} ${date.end.day} ${date.end.year}` : null,
      listingDateText: `${date.start.month} ${date.start.day} ${date.start.year}`,
      listingTimeText: listingTimeText(card),
    });
  }
  return out;
}

/** Fetch the ICS for one event. This is where the real dates live. */
export async function fetchIcs(articleId: string, slug: string): Promise<IcsInfo | null> {
  const url = `${ICS_API}?articleId=${encodeURIComponent(articleId)}&langId=${LANGUAGE_ID}&isGoogle=true`;
  const res = await politeFetch(url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
  if (!res || !res.ok) return null;
  let payload: { url?: string };
  try {
    payload = await res.json();
  } catch {
    return null;
  }
  if (!payload?.url) return null;

  const qIndex = payload.url.indexOf('?');
  if (qIndex === -1) return null;
  const params = new URLSearchParams(payload.url.slice(qIndex + 1));
  const dates = params.get('dates');
  if (!dates) return null;
  const [rawStart, rawEnd] = dates.split('/');
  const startInstant = parseIcsInstant(rawStart);
  const endInstant = parseIcsInstant(rawEnd);
  if (!startInstant || !endInstant) return null;

  return {
    startInstant,
    endInstant,
    rawStart,
    rawEnd,
    title: params.get('text'),
    location: params.get('location'),
    details: params.get('details'),
    sourceUrl: `${SOURCE_BASE}/en/${slug}`,
  };
}

/** The article id the detail page uses for its ICS call. */
export async function fetchArticleId(slug: string): Promise<string | null> {
  const res = await politeFetch(`${SOURCE_BASE}/en/${slug}`);
  if (!res || !res.ok) return null;
  const html = await res.text();
  const m = /id="hdnArtId"[^>]*value="(\d+)"/i.exec(html) || /value="(\d+)"[^>]*id="hdnArtId"/i.exec(html);
  return m ? m[1] : null;
}

/**
 * The detail page, and the time it LITERALLY DISPLAYS.
 *
 * The detail page puts the event's time in `status-time-wrapper`
 * ("12:00 PM - 10:00 PM"). When the event has no time — a day-long
 * festival — that wrapper is simply ABSENT. Its absence is the fact:
 * the source shows no time, so we store no time.
 *
 * The page also carries an `og:image` — the fallback poster, used when the
 * listing card has no usable flyer.
 *
 * One request serves all three, so this replaces `fetchArticleId` rather
 * than adding a second fetch.
 */
export async function fetchDetailPage(
  slug: string
): Promise<{ articleId: string | null; timeText: string | null; ogImage: string | null }> {
  const res = await politeFetch(`${SOURCE_BASE}/en/${slug}`);
  if (!res || !res.ok) return { articleId: null, timeText: null, ogImage: null };
  const html = await res.text();
  const m = /id="hdnArtId"[^>]*value="(\d+)"/i.exec(html) || /value="(\d+)"[^>]*id="hdnArtId"/i.exec(html);
  const ogM =
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html) ||
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(html);
  return {
    articleId: m ? m[1] : null,
    timeText: rawTimeTextFromDetail(html),
    ogImage: ogM ? decodeEntities(ogM[1]) : null,
  };
}

/**
 * HEAD-validate an image URL before it goes near the database.
 *
 * A poster that 404s, or that serves "text/html" because the site answered
 * with an error page, renders as a BROKEN IMAGE on the live site — which is
 * exactly what shipped. So: 200 and an image content-type, or nothing.
 *
 * Retry once, then give up and return null. A null image renders as the
 * branded placeholder, which is honest; a broken image is not.
 */
export async function validateImageUrl(url: string | null): Promise<string | null> {
  if (!url) return null;
  const absolute = url.startsWith('//') ? `https:${url}` : url;
  if (!/^https?:\/\//i.test(absolute)) return null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(absolute, {
        method: 'HEAD',
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) continue;
      const type = (res.headers.get('content-type') || '').toLowerCase();
      if (type.startsWith('image/')) return absolute;

      // Some CDNs answer HEAD with a generic type but serve the image fine
      // on GET. One GET with a Range request settles it without pulling the
      // whole file.
      //
      // AND THEN: the CONTENT-TYPE CAN BE WRONG ON THE GET TOO.
      //
      // tourismbh.com - the host bahrain.com serves its flyers from -
      // answers every request with `application/octet-stream`, even for a
      // perfectly good 21KB WebP. So both header checks failed, the flyer
      // was thrown away, and 16 of the 19 bahrain.com events went live
      // with no poster at all:
      //
      //   HEAD  content-type: application/octet-stream
      //   GET   content-type: application/octet-stream
      //         the bytes:      524946462653000057454250 -> RIFF  (WEBP)
      //
      // The header is the CDN's opinion. The BYTES are the truth, and
      // every image format has a magic number at a fixed offset. So the
      // bytes are read, and the file is accepted when they say image -
      // even when the header says octet-stream.
      //
      // This still rejects what it must: an HTML error page served with
      // a 200 has no magic number, so it is rejected.
      if (!type || type === 'application/octet-stream' || type === 'binary/octet-stream') {
        const get = await fetch(absolute, {
          method: 'GET',
          headers: { Range: 'bytes=0-63' },
          signal: AbortSignal.timeout(15000),
        });
        if (get.ok) {
          const getType = (get.headers.get('content-type') || '').toLowerCase();
          if (getType.startsWith('image/')) return absolute;

          // The header says octet-stream. Read the bytes.
          const buf = Buffer.from(await get.arrayBuffer());
          if (isImageBytes(buf)) return absolute;
        }
      }
    } catch {
      /* retry once */
    }
  }
  return null;
}

/**
 * THE POSTER FALLBACK ORDER.
 *
 *   1. the source's own flyer (the listing card's <img>)
 *   2. og:image from the event's own detail page
 *   3. null — which the site renders as a branded placeholder
 *
 * Returns the URL and WHICH source won, so the row records it.
 */
export async function resolveEventImage(
  flyerUrl: string | null,
  ogImageUrl: string | null
): Promise<{ url: string | null; source: 'flyer' | 'og:image' | null }> {
  const flyer = await validateImageUrl(flyerUrl);
  if (flyer) return { url: flyer, source: 'flyer' };
  const og = await validateImageUrl(ogImageUrl);
  if (og) return { url: og, source: 'og:image' };
  return { url: null, source: null };
}

/**
 * Parse the source's own time text into a start and an end.
 *
 *   "12:00 PM - 10:00 PM"  →  { start: "12:00", end: "22:00" }
 *   "8:00 PM"              →  { start: "20:00", end: null }
 *   ""  or  null           →  { start: null,    end: null }   ← NO TIME
 *
 * A single time means the source gives a start and no end. Two tokens mean
 * a range. Anything unparseable yields nulls — never a default.
 */
export function parseTimeRange(timeText: string | null): { start: string | null; end: string | null } {
  if (!timeText || !timeText.trim()) return { start: null, end: null };
  const tokens = timeText.split(/\s*[-–—]\s*|\s+to\s+/i).map((t) => t.trim()).filter(Boolean);
  const toHm = (token: string): string | null => {
    const m = /^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/.exec(token.trim());
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2]);
    const ampm = (m[3] || '').toLowerCase();
    if (ampm === 'pm' && h !== 12) h += 12;
    if (ampm === 'am' && h === 12) h = 0;
    if (h > 23 || min > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  };
  const start = tokens.length ? toHm(tokens[0]) : null;
  const end = tokens.length > 1 ? toHm(tokens[1]) : null;
  return { start, end };
}

/**
 * Normalised title, for cross-source dedupe against Platinumlist.
 * Lowercased, punctuation stripped, whitespace collapsed.
 */
export function normaliseTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(at|the|in|on)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalised venue, for the same dedupe. */
export function normaliseVenue(venue: string | null): string {
  if (!venue) return '';
  return venue
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/*
 * THE CATEGORY.
 *
 * The old version was a keyword match with a fallback:
 *
 *   if (/concert|music|band|.../.test(text)) return 'Concerts';
 *   ...
 *   return 'Entertainment';
 *
 * So every event the keywords did not cover became "Entertainment" - a
 * guess, and it is why the bahrain_calendar rows carried capitalised
 * categories the site's own filters do not recognise.
 *
 * The mapper now lives in src/lib/events/category.ts, the most specific
 * pattern wins, and there is NO fallback: an unmapped event is
 * UNCATEGORISED, never a guess.
 *
 * The source's OWN category label is preferred when it has one - the
 * Bahrain calendar categorises its own listings, and that is a better
 * signal than a keyword match over the copy.
 */
export function detectCategory(
  name: string,
  description: string,
  sourceCategory?: string | null
): string | null {
  // The source's own label, normalised to the site's vocabulary.
  if (sourceCategory) {
    const alias = CATEGORY_ALIASES[sourceCategory];
    if (alias) return alias;
    const lowered = sourceCategory.trim().toLowerCase();
    if (KNOWN_EVENT_CATEGORIES.includes(lowered)) return lowered;
  }
  return classifyEvent(name, description).category;
}

/**
 * The DEDUPE key. The brief: "Match on normalised title + date + venue."
 * If an event already exists from another source, do NOT create a duplicate —
 * enrich the existing row instead, and record which sources it came from.
 */
export function dedupeKey(title: string, date: string, venue: string | null): string {
  return `${normaliseTitle(title)}|${date}|${normaliseVenue(venue)}`;
}

export interface ScrapedEvent {
  slug: string;
  title: string;
  venue: string | null;
  category: string | null;
  image: string | null;
  /** WHICH source supplied the image: 'flyer' | 'og:image' | null. */
  imageSource: 'flyer' | 'og:image' | null;
  bookingUrl: string | null;
  articleId: string;
  /** null when the page has no ICS (a festival hub page, not an event article). */
  ics: IcsInfo | null;
  startDate: string;
  endDate: string;
  /** NULL when the source displays no time. Never a default. */
  startTime: string | null;
  /** NULL when the source displays no end time. Never a default. */
  endTime: string | null;
  /** The source's own time text, verbatim. Empty/null means NO TIME. */
  rawTimeText: string | null;
  listingDate: string | null;
  listingEndDate: string | null;
  listingDateText: string;
  listingEndDateText: string | null;
  listingTimeText: string | null;
  dateMismatch: boolean;
  description: string | null;
}

/**
 * Fetch the whole listing (all pages) and enrich every event with its ICS.
 *
 * TWO KINDS OF PAGE
 * -----------------
 * - An EVENT page (18 of 19 today) has `hdnArtId` and an ICS export. The ICS
 *   gives the authoritative start AND end, to the second.
 * - A FESTIVAL HUB page (e.g. "Muharraq Nights 2026") has NO `hdnArtId` and
 *   NO ICS — it is a hub, not an event article. Its card still carries one or
 *   two date-range blocks, so the LISTING is the only source of truth for it.
 *
 * Both are handled. The hub pages are NOT skipped: they are real festivals on
 * the source's calendar and they belong on our events page. Their raw text is
 * the listing's own date text, which is a Bahrain wall-clock string.
 */
export async function scrapeAll(onProgress?: (msg: string) => void): Promise<ScrapedEvent[]> {
  const log = onProgress ?? (() => {});

  const listingRes = await politeFetch(
    `${LISTING_API}?categoryId=${CATEGORY_ID}&languageID=${LANGUAGE_ID}&page=1&search=`,
    { headers: { 'X-Requested-With': 'XMLHttpRequest' } }
  );
  if (!listingRes || !listingRes.ok) {
    throw new Error('listing fetch failed');
  }
  const firstPage = (await listingRes.json()) as { items: string; totalPages: number };
  const totalPages = Math.max(1, Number(firstPage.totalPages) || 1);

  let cards: ListingEvent[] = parseListingCards(firstPage.items);
  for (let page = 2; page <= totalPages; page++) {
    const r = await politeFetch(
      `${LISTING_API}?categoryId=${CATEGORY_ID}&languageID=${LANGUAGE_ID}&page=${page}&search=`,
      { headers: { 'X-Requested-With': 'XMLHttpRequest' } }
    );
    if (!r || !r.ok) continue;
    const p = (await r.json()) as { items: string };
    cards = cards.concat(parseListingCards(p.items));
  }
  log(`listing: ${cards.length} events across ${totalPages} pages`);

  const out: ScrapedEvent[] = [];
  for (const card of cards) {
    const detail = await fetchDetailPage(card.slug);
    const detailTimeText = detail.timeText;
    const articleId = detail.articleId;

    // THE POSTER: flyer -> og:image -> null, each HEAD-validated.
    const resolvedImage = await resolveEventImage(card.image, detail.ogImage);
    if (card.image && !resolvedImage.url) {
      log(`  flyer unusable, og:image ${resolvedImage.source ? 'used' : 'unusable too'}: ${card.slug}`);
    }
    const ics = articleId ? await fetchIcs(articleId, card.slug) : null;

    const listingDate = bahrainCalendarDate(card.listingMonth, card.listingDay, card.listingYear);
    const listingEndDate = card.listingEndDateText
      ? bahrainCalendarDate(
          card.listingEndDateText.split(' ')[0],
          card.listingEndDateText.split(' ')[1],
          card.listingEndDateText.split(' ')[2]
        )
      : null;

    let startDate: string;
    let endDate: string;
    let dateMismatch = false;

    if (ics) {
      // ── THE DATES. Bahrain wall clock, explicit zone. ────────────────
      startDate = bahrainCalendarDateFromInstant(ics.startInstant);
      endDate = bahrainCalendarDateFromInstant(ics.endInstant);
      // The listing card and the ICS must agree on the START day.
      dateMismatch = !!(listingDate && listingDate !== startDate);
    } else {
      // A festival hub page. The listing IS the source of truth for it.
      if (!listingDate) {
        log(`  skip (no ICS and no listing date): ${card.slug}`);
        continue;
      }
      startDate = listingDate;
      endDate = listingEndDate ?? listingDate;
      log(`  hub page (no ICS, using listing dates): ${card.slug} ${startDate} → ${endDate}`);
    }

    /*
     * THE TIME — and this is where the first run went wrong.
     *
     * The ICS instant carries a TIME-OF-DAY, but for an event whose source
     * page displays no time it is MIDNIGHT — a placeholder, not a fact. The
     * first run turned that placeholder into a real "00:00" start and a
     * "00:00 - 23:59" span, and the site rendered "Thursday, December 3,
     * 2026 · 12:00 AM" for a day-long festival. We invented it.
     *
     * So the time comes from ONE place only: the time the source LITERALLY
     * DISPLAYS. The detail page shows it in `status-time-wrapper`
     * ("12:00 PM - 10:00 PM"). If the source displays no time, the stored
     * time is NULL. A NULL is correct data; a midnight default is invented
     * data.
     */
    const rawTimeText = detailTimeText ?? card.listingTimeText ?? null;
    const parsed = rawTimeText ? parseTimeRange(rawTimeText) : { start: null, end: null };
    const startTime = parsed.start;
    const endTime = parsed.end;

    out.push({
      slug: card.slug,
      title: card.title || ics?.title || '',
      venue: card.venue || ics?.location || null,
      category: card.category,
      image: resolvedImage.url,
      imageSource: resolvedImage.source,
      bookingUrl: card.bookingUrl,
      articleId: articleId ?? card.slug,
      ics,
      startDate,
      endDate,
      startTime,
      endTime,
      rawTimeText,
      listingDate,
      listingEndDate,
      listingDateText: card.listingDateText,
      listingEndDateText: card.listingEndDateText,
      listingTimeText: card.listingTimeText,
      dateMismatch,
      description: stripTags(ics?.details || '').slice(0, 4000) || null,
    });
  }
  return out;
}

export interface ParityRow {
  title: string;
  source_page_date: string;
  source_page_time: string;
  source_ics_range: string;
  stored: string;
  rendered: string;
  /** THE NEW COLUMN: did the source actually display a time? */
  source_had_a_time: string;
  match: boolean;
  /** Assertion failures for this row. Empty = clean. */
  violations: string[];
}

/**
 * THE MANDATORY DATE-PARITY GATE — upgraded.
 *
 * The first version of this gate passed 10/10 WHILE THE SITE WAS SHIPPING
 * INVENTED TIMES, because it only asked "does the stored value match the
 * source?" and the stored value had been derived from a midnight
 * PLACEHOLDER in the ICS. Measuring source-vs-stored is not enough: the
 * stored value can be wrong in BOTH columns at once.
 *
 * So the gate now asserts BOTH halves:
 *   1. WHAT WE HAVE MATCHES THE SOURCE, and
 *   2. WE HAVE NOT MANUFACTURED ANYTHING THE SOURCE DID NOT CONTAIN.
 *
 * The new assertions:
 *   a) raw_time_text empty  →  parsed time is null AND nothing renders a time.
 *   b) No 00:00 start unless raw_time_text literally shows midnight.
 *   c) No 00:00–23:59 span unless the source says all-day.
 *   d) The table keeps source-vs-DB-vs-rendered and gains "source had a time?".
 *
 * Any violation fails the run and publishes nothing.
 */
export function buildParityGate(events: ScrapedEvent[], count = 10): ParityRow[] {
  const spread = pickSpread(events, count);
  return spread.map((e) => {
    const violations: string[] = [];

    let rederivedDate: string | null = null;
    let rederivedEndDate: string | null = null;
    let sourceRange: string;

    if (e.ics) {
      const s = parseIcsInstant(e.ics.rawStart);
      const en = parseIcsInstant(e.ics.rawEnd);
      rederivedDate = s ? bahrainCalendarDateFromInstant(s) : null;
      rederivedEndDate = en ? bahrainCalendarDateFromInstant(en) : null;
      sourceRange = `${e.ics.rawStart}/${e.ics.rawEnd}`;
    } else {
      rederivedDate = e.listingDate;
      rederivedEndDate = e.listingEndDate ?? e.listingDate;
      sourceRange = `${e.listingDateText}${e.listingEndDateText ? ' - ' + e.listingEndDateText : ''} (listing)`;
    }

    // ── The original check: does what we have match the source? ──────────
    let match = rederivedDate === e.startDate && rederivedEndDate === e.endDate;

    // ── (a) No source time → no stored time. ────────────────────────────
    const rawEmpty = !e.rawTimeText || !e.rawTimeText.trim();
    if (rawEmpty && (e.startTime !== null || e.endTime !== null)) {
      violations.push(
        `raw_time_text is empty but a time was stored (start=${e.startTime} end=${e.endTime})`
      );
      match = false;
    }

    // ── (b) No 00:00 start unless the source literally shows midnight. ───
    if (e.startTime === '00:00') {
      const showsMidnight = !!e.rawTimeText && /12:00\s*AM/i.test(e.rawTimeText);
      if (!showsMidnight) {
        violations.push(
          `start_time is 00:00 but raw_time_text ${JSON.stringify(e.rawTimeText ?? null)} does not literally show midnight`
        );
        match = false;
      }
    }

    // ── (c) No 00:00–23:59 span unless the source says all-day. ────────
    if (e.startTime === '00:00' && e.endTime === '23:59') {
      const allDay = !!e.rawTimeText && /all\s*day/i.test(e.rawTimeText);
      if (!allDay) {
        violations.push(
          `a 00:00-23:59 span was stored but the source does not say all-day (raw_time_text=${JSON.stringify(e.rawTimeText ?? null)})`
        );
        match = false;
      }
    }

    // ── The stored time must be derivable from the raw source string. ────
    if (!rawEmpty) {
      const reparsed = parseTimeRange(e.rawTimeText);
      if (reparsed.start !== e.startTime || reparsed.end !== e.endTime) {
        violations.push(
          `stored time ${e.startTime ?? 'null'}-${e.endTime ?? 'null'} does not match the raw source text ${JSON.stringify(e.rawTimeText)} (${reparsed.start ?? 'null'}-${reparsed.end ?? 'null'})`
        );
        match = false;
      }
    }

    return {
      title: e.title,
      source_page_date: e.listingDateText + (e.listingEndDateText ? ` - ${e.listingEndDateText}` : ''),
      source_page_time: e.rawTimeText ?? 'no time shown',
      source_ics_range: sourceRange,
      stored: `${e.startDate} ${e.startTime ?? '(no time)'} → ${e.endDate} ${e.endTime ?? '(no time)'}`,
      rendered: `${e.startDate}${e.startTime ? ' ' + e.startTime : ' (date only)'}`,
      source_had_a_time: e.rawTimeText ? 'yes' : 'no',
      match,
      violations,
    };
  });
}

/**
 * Pick up to `count` events SPREAD across the range — not the first N, which
 * would all come from the same page of the listing.
 */
export function pickSpread<T extends { listingDateText: string }>(rows: T[], count: number): T[] {
  if (rows.length <= count) return rows;
  const sorted = [...rows].sort((a, b) => a.listingDateText.localeCompare(b.listingDateText));
  const out: T[] = [];
  const step = sorted.length / count;
  for (let i = 0; i < count; i++) {
    out.push(sorted[Math.floor(i * step)]);
  }
  return out;
}
