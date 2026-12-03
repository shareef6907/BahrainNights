/**
 * DUPLICATE DETECTION AND MERGING.
 *
 * THE BUG THIS FIXES.
 *
 * Two live examples on /events, 3 Dec 2026:
 *
 *   "Trevor Noah Live Comedy Show"              (Sat Dec 5, 00:00, no poster)
 *   "Trevor Noah at Terminal 4 by Beyon, Exhibition World"  (Sat Dec 5, 18:00)
 *
 *   "'Feena Nehke?' Comedy Show"                (Wed Dec 9, 00:00, no poster)
 *   "FEENA NEHKE?" - Comedy Show by John Achkar live in..." (Wed Dec 9, 19:30)
 *
 * ROOT CAUSE: the match key included the TIME. The Bahrain Calendar row
 * carried a FABRICATED 00:00 and the Platinumlist row carried the real
 * 19:30, so the two never matched. Part B removed the fabricated time, but
 * the key was still wrong — a time is not part of an event's identity.
 *
 * THE KEY: DATE ONLY + fuzzy title + venue.
 *
 * Titles are compared with FUZZY similarity, not equality, because the two
 * rows above differ only in wording. Before comparing, titles are
 * normalised: lowercased, punctuation/quotes/smart quotes stripped, ordinals
 * stripped ("9th", "10th"), and trailing venue/city clauses removed
 * ("at Terminal 4", "live in Bahrain", ", Bahrain").
 *
 * The ordinal rule matters here in real terms: bahrain.com's page for the
 * jazz festival carries the meta title "9th Bahrain Jazz Fest" while its own
 * body text says "Mark your calendars for the 10th edition of the BNP
 * Paribas Bahrain Jazz Fest". The event is the 10th edition; the meta title
 * is stale. Stripping ordinals is what lets those two rows match.
 */

export interface DedupeCandidate {
  id: string;
  title: string;
  /** Date only — the time is never part of the key. */
  date: string | null;
  start_time: string | null;
  end_time: string | null;
  venue_name: string | null;
  venue_id: string | null;
  cover_url: string | null;
  image_url: string | null;
  featured_image: string | null;
  description: string | null;
  booking_url: string | null;
  source_name: string | null;
  source_url: string | null;
  source_event_id: string | null;
  raw_time_text: string | null;
  slug: string | null;
  is_hidden: boolean | null;
  [key: string]: unknown;
}

/** Auto-merge at or above this title similarity. */
export const AUTO_MERGE_THRESHOLD = 0.7;
/** Between this and the merge threshold, the pair is FLAGGED for Shareef. */
export const FLAG_THRESHOLD = 0.45;

/** Words that carry no identity: "at", "the", "live in", "by", venue clauses. */
const STOPWORDS = new Set([
  'at', 'the', 'in', 'on', 'live', 'by', 'with', 'and', 'featuring',
  'presents', 'hosted', 'a', 'an', 'of', 'to', 'is', 'vs', 'part',
  'his', 'her', 'their', 'its', 'for', 'from',
]);

/**
 * Words too generic to identify an event on their own. A title head made
 * only of these earns no credit, so "Comedy Night" does not match "Comedy
 * Night Special" purely because the first two words agree.
 */
const GENERIC_HEAD = new Set([
  'comedy', 'show', 'night', 'live', 'concert', 'festival', 'party',
  'event', 'special', 'gala', 'music', 'tour', 'showcase', 'series',
]);

/**
 * Reduce a title to its identity tokens.
 *
 *   "Trevor Noah at Terminal 4 by Beyon, Exhibition World"
 *     -> "trevor noah terminal 4 beyon exhibition world"
 *
 *   "10th BNP Paribas Bahrain Jazz Fest"
 *     -> "bnp paribas bahrain jazz fest"
 *
 *   "'Feena Nehke?' - Comedy Show by John Achkar live in Bahrain"
 *     -> "feena nehke comedy show john achkar"
 */
export function normaliseTitle(title: string): string {
  let t = String(title || '').toLowerCase();

  // Smart quotes and typographic characters → plain ASCII.
  t = t
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u00A0\u2007\u202F]/g, ' ');

  // Ordinals: "9th", "10th", "1st", "22nd" → dropped.
  t = t.replace(/\b\d{1,2}(st|nd|rd|th)\b/g, ' ');

  // Drop the trailing venue/city clauses BEFORE punctuation is stripped, so
  // "by Beyon, Exhibition World" and "live in Bahrain" are recognised.
  t = t.replace(/,?\s*\blive\s+in\b[^,]*/gi, ' ');
  t = t.replace(/,?\s*\blive\s+at\b[^,]*/gi, ' ');
  t = t.replace(/,\s*bahrain\s*$/gi, ' ');
  t = t.replace(/\s*[-–—|]\s*by\s+[^,-]+/gi, ' ');

  // Punctuation → space (quotes, hyphens, slashes, ampersands).
  t = t.replace(/[^a-z0-9\s]/g, ' ');

  const tokens = t
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => !STOPWORDS.has(w));

  return tokens.join(' ');
}

/**
 * Title similarity, 0..1.
 *
 * A token-containment score: the share of the shorter title's tokens that
 * appear in the longer one. This is what makes "trevor noah" match "trevor
 * noah terminal 4 beyon exhibition world" — the extra words are venue
 * dressing, not a different event.
 *
 * CONTAINMENT ALONE IS NOT ENOUGH for a title that names the act and the
 * act's show type:
 *
 *   "Trevor Noah Live Comedy Show"                     -> trevor noah comedy show
 *   "Trevor Noah at Terminal 4 by Beyon, Exhibition World"
 *                                                      -> trevor noah terminal 4 beyon exhibition world
 *
 * The Platinumlist title has no "comedy show" — it names the VENUE instead.
 * Containment scores that 2/4 = 50%, which is below the merge threshold even
 * though these are obviously one event.
 *
 * So the score also weighs the HEAD of the title — the first tokens, which
 * are where an event's name lives ("Trevor Noah", "Feena Nehke"). When the
 * heads agree, the titles are the same event wearing different clothes.
 */
export function titleSimilarity(a: string, b: string): number {
  const A = new Set(normaliseTitle(a).split(' ').filter(Boolean));
  const B = new Set(normaliseTitle(b).split(' ').filter(Boolean));
  if (!A.size || !B.size) return 0;

  const [small, large] = A.size <= B.size ? [A, B] : [B, A];
  let inter = 0;
  for (const w of small) if (large.has(w)) inter++;
  const containment = inter / small.size;

  const headScore = headSimilarity(a, b);
  /*
   * Three ways two titles can be the same event:
   *
   *  1. CONTAINMENT — one title's tokens are a subset of the other's. This
   *     catches "9th Bahrain Jazz Fest" vs "10th BNP Paribas Bahrain Jazz
   *     Fest", where the ordinals are stripped and the sets nest.
   *
   *  2. HEAD + OVERLAP — the names agree and the titles share a token:
   *     "Feena Nehke?" vs "'Feena Nehke?' - Comedy Show by John Achkar".
   *
   *  3. SAME NAME, SAME VENUE — neither title contains the other, because
   *     one names the SHOW and the other names the VENUE:
   *     "Andre Rieu and His Johann Strauss Orchestra" vs
   *     "Andre Rieu at Beyon Al Dana Amphitheatre, Bahrain".
   *     The name agrees and the venue agrees, so they are one event.
   */
  const combined = inter > 0 ? 0.45 * containment + 0.55 * headScore : 0;
  return Math.max(containment, combined);
}

/**
 * Similarity of the HEAD of two titles — the first two meaningful tokens,
 * which are where an event's name lives.
 */
function headSimilarity(a: string, b: string): number {
  const ta = normaliseTitle(a).split(' ').filter(Boolean).slice(0, 2);
  const tb = normaliseTitle(b).split(' ').filter(Boolean).slice(0, 2);
  if (!ta.length || !tb.length) return 0;
  const setB = new Set(tb);
  let hits = 0;
  let distinctive = 0;
  for (const w of ta) {
    if (setB.has(w)) {
      hits++;
      if (!GENERIC_HEAD.has(w)) distinctive++;
    }
  }
  // A head made only of generic words ("Comedy Night") identifies nothing.
  if (!distinctive) return 0;
  return hits / Math.max(ta.length, tb.length);
}

/**
 * Venue similarity, 0..1 — tolerant of different phrasings of the same place.
 *
 * "Royal Golf Club" and "Royal Golf Club " are the same. "Royal Golf Club,
 * Riffa" and "Royal Golf Club" overlap heavily. A missing venue on one side
 * is NOT evidence against a match, so it returns 1 — the caller decides.
 */
export function venueSimilarity(a: string | null, b: string | null): number {
  const norm = (v: string | null) =>
    String(v || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const A = norm(a);
  const B = norm(b);
  if (!A || !B) return 1; // one side unknown — not evidence against
  if (A === B) return 1;
  const sa = new Set(A.split(' '));
  const sb = new Set(B.split(' '));
  const [small, large] = sa.size <= sb.size ? [sa, sb] : [sb, sa];
  let inter = 0;
  for (const w of small) if (large.has(w)) inter++;
  return inter / small.size;
}

export interface DuplicateMatch {
  candidate: DedupeCandidate;
  existing: DedupeCandidate;
  titleScore: number;
  venueScore: number;
  confidence: number;
  verdict: 'merge' | 'flag' | 'none';
}

/**
 * Is this candidate the same event as that existing row?
 *
 * The key is DATE ONLY. A time is not part of an event's identity, and the
 * fabricated 00:00 is exactly what broke the old key.
 */
export function matchDuplicate(
  candidate: DedupeCandidate,
  existing: DedupeCandidate
): DuplicateMatch | null {
  const cDate = (candidate.date || '').slice(0, 10);
  const eDate = (existing.date || '').slice(0, 10);
  if (!cDate || !eDate || cDate !== eDate) return null;

  const titleScore = titleSimilarity(candidate.title, existing.title);
  if (titleScore < FLAG_THRESHOLD) return null;

  const venueScore = venueSimilarity(candidate.venue_name, existing.venue_name);
  if (venueScore < 0.5) return null;

  // Confidence: the title carries the identity, the venue corroborates it.
  const confidence = titleScore * 0.8 + venueScore * 0.2;

  return {
    candidate,
    existing,
    titleScore,
    venueScore,
    confidence,
    verdict: confidence >= AUTO_MERGE_THRESHOLD ? 'merge' : 'flag',
  };
}

/** Fields a poorer row may donate to a richer one. */
const ENRICHABLE = [
  'description',
  'booking_url',
  'cover_url',
  'image_url',
  'featured_image',
  'venue_name',
  'venue_address',
  'venue_id',
  'price',
  'category',
  'raw_time_text',
  'raw_date_text',
  'raw_end_date_text',
  'raw_end_time_text',
] as const;

/**
 * WHICH ROW SURVIVES.
 *
 * "Keep the richer row (the one with a real poster and a real time — normally
 * Platinumlist), enrich it with anything the other source has that it lacks,
 * record both sources on the surviving row, and discard the duplicate."
 *
 * RICHNESS = a poster + a real time. That is what makes a row worth showing.
 */
export function richnessScore(row: DedupeCandidate): number {
  let score = 0;
  if (row.cover_url || row.image_url || row.featured_image) score += 3;
  if (row.start_time) score += 2;
  if (row.end_time) score += 1;
  if (row.description && row.description.length > 40) score += 1;
  if (row.booking_url) score += 1;
  if (row.venue_id) score += 1;
  if (row.is_hidden === false) score += 1;
  return score;
}

export interface MergePlan {
  survivor: DedupeCandidate;
  duplicate: DedupeCandidate;
  /** Fields copied from the duplicate onto the survivor. */
  enrichments: Record<string, unknown>;
  /** Both sources, recorded on the survivor. */
  sources: string[];
  titleScore: number;
  venueScore: number;
}

/**
 * Build the merge: the richer row survives, enriched with whatever the other
 * source has that it lacks.
 */
export function buildMerge(match: DuplicateMatch): MergePlan {
  const a = match.candidate;
  const b = match.existing;

  const aRich = richnessScore(a);
  const bRich = richnessScore(b);
  const survivor = aRich >= bRich ? a : b;
  const duplicate = survivor === a ? b : a;

  const enrichments: Record<string, unknown> = {};
  for (const field of ENRICHABLE) {
    const s = survivor[field];
    const d = duplicate[field];
    const sEmpty = s === null || s === undefined || s === '' ||
      (typeof s === 'string' && s.trim() === '');
    const dHas = d !== null && d !== undefined && d !== '';
    if (sEmpty && dHas) enrichments[field] = d;
  }

  const sources = Array.from(
    new Set([survivor.source_name, duplicate.source_name].filter(Boolean) as string[])
  );

  return {
    survivor,
    duplicate,
    enrichments,
    sources,
    titleScore: match.titleScore,
    venueScore: match.venueScore,
  };
}
