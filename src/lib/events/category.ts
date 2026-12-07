/**
 * THE EVENT CATEGORY MAPPER.
 *
 * THE DEFECT
 * ----------
 * The Platinumlist adapter assigned a category with a keyword match and
 * a fallback:
 *
 *   if (text.includes('concert') || text.includes('music') || ...) return 'concerts';
 *   ...
 *   return 'events';
 *
 * The keyword match was far too loose, and the fallback was a guess. The
 * result was that a brunch, a steak night and a horse race were all
 * tagged Concerts, because the word "live" or "night" appeared somewhere
 * in the copy.
 *
 * THE RULE
 * -------
 * An unmapped event is UNCATEGORISED. Never a guess.
 *
 * The order of the checks matters: the most specific pattern wins. A
 * "Friday brunch at Mövenpick" is dining, even though it says "night" and
 * "live" elsewhere in the copy. A "Thursday horse race" is sports, even
 * though the venue has a "club" in its name.
 *
 * The categories are the ones the site's own event filters use:
 * concerts, comedy, nightlife, sports, cultural, family, dining,
 * exhibitions, festivals, shopping, community, business, wellness.
 */

export interface CategoryDecision {
  /** The canonical category, or null when the source does not say. */
  category: string | null;
  /** Why, for the audit trail. */
  reason: string;
}

/**
 * The category patterns, most specific first.
 *
 * `re` matches against the lower-cased title + description.
 */
const PATTERNS: Array<{ category: string; re: RegExp; reason: string }> = [
  // --- dining: checked before everything, because "brunch" pages,
  // "dinner show" and "night" copy all mention live music.
  {
    category: 'dining',
    re: /\b(brunch|buffet|breakfast|lunch|dinner|dinner show|dining|restaurant|food festival|iftar|tea time|high tea)\b/i,
    reason: 'dining keyword',
  },
  // --- sport: before nightlife, because a race at a club is a race.
  {
    category: 'sports',
    re: /\b(racing|horse racing|race day|derby|grand prix|formula 1|\bf1\b|football|match|league|tournament|championship|marathon|ironman|triathlon|race|scores?|kick[- ]?off|playoffs?)\b/i,
    reason: 'sport keyword',
  },
  // --- comedy
  {
    category: 'comedy',
    re: /\b(comedy|stand[- ]?up|standup|comedian|improv|open mic|laugh|humour|humor|gag night)\b/i,
    reason: 'comedy keyword',
  },
  // --- exhibitions and festivals
  {
    category: 'exhibitions',
    re: /\b(exhibition|exhibitions|museum show|gallery exhibition|solo exhibition|art exhibition|expo\b|trade show)\b/i,
    reason: 'exhibition keyword',
  },
  {
    category: 'festivals',
    re: /\b(festival|festivals|carnival|celebration|season of|festival season)\b/i,
    reason: 'festival keyword',
  },
  // --- family and kids
  {
    category: 'family',
    re: /\b(family|families|kids?|children|childhood|school holiday|park opening|character meet|playground)\b/i,
    reason: 'family keyword',
  },
  // --- shopping
  {
    category: 'shopping',
    re: /\b(shopping festival|shopping mall|market|marketplace|shopping|retail|bazaar|souk|pop[- ]?up shop)\b/i,
    reason: 'shopping keyword',
  },
  // --- community
  {
    category: 'community',
    re: /\b(charity|volunteer|community|fundraiser|awareness|memorial|marathon for|walk for)\b/i,
    reason: 'community keyword',
  },
  // --- wellness
  {
    category: 'wellness',
    re: /\b(yoga|pilates|meditation|mindfulness|wellness|spa|spa day|fitness class|workshop)\b/i,
    reason: 'wellness keyword',
  },
  // --- business
  {
    category: 'business',
    re: /\b(business|conference|networking|seminar|webinar|expo|trade|masterclass|workshop|corporate)\b/i,
    reason: 'business keyword',
  },
  // --- cultural: theatre, exhibitions of another kind, heritage
  {
    category: 'cultural',
    re: /\b(theatre|theater|theatre show|musical|pantomime|play|opera|ballet|recital|orchestra|heritage|pearling|museum|monument|majestic|concert hall|classical|choir|gala dinner)\b/i,
    reason: 'cultural keyword',
  },
  // --- nightlife: club nights, DJs, parties. Checked after dining, sport,
  // comedy and festivals, because "club night" and "party" appear in
  // plenty of things that are not nightlife.
  {
    category: 'nightlife',
    re: /\b(nightclub|club night|rooftop|lounge party|rave|dj set|dj night|techno night|disco night|open mic night|karaoke night|pub night|beer garden|ladies night|girls night)\b/i,
    reason: 'nightlife keyword',
  },
  // --- concerts. LAST, because almost every event copy says "live" and
  // many say "concert" in passing about a DJ.
  {
    category: 'concerts',
    re: /\b(concert|concerts|tour|album release|orchestra orchestra|band\b|singer|musician|gig\b|showcase|headline|music night|concert night|featuring\b.*\bband)\b/i,
    reason: 'concert keyword',
  },
];

/**
 * Decide the category for an event.
 *
 * Returns null when the source does not say what the event IS. The caller
 * must then leave the row uncategorised. It must NOT default to
 * 'concerts' or 'events'.
 */
export function classifyEvent(title: string, description: string | null): CategoryDecision {
  const text = `${title ?? ''} ${description ?? ''}`;

  for (const p of PATTERNS) {
    if (p.re.test(text)) {
      return { category: p.category, reason: p.reason };
    }
  }

  return {
    category: null,
    reason: 'no category pattern matched - left UNCATEGORISED rather than guessed',
  };
}

/**
 * The categories that mean the same thing, so a re-map can consolidate
 * the source's inconsistent casing.
 */
export const CATEGORY_ALIASES: Record<string, string> = {
  Concerts: 'concerts',
  Comedy: 'comedy',
  Sports: 'sports',
  Family: 'family',
  Entertainment: 'entertainment',
  Exhibitions: 'exhibitions',
  Festivals: 'festivals',
  arts: 'arts',
  music: 'music',
  shopping: 'shopping',
  community: 'community',
  special: 'special',
  dining: 'dining',
};

/** The categories the site's own event filters recognise. */
export const KNOWN_EVENT_CATEGORIES = [
  'concerts',
  'comedy',
  'nightlife',
  'sports',
  'cultural',
  'family',
  'dining',
  'exhibitions',
  'festivals',
  'shopping',
  'community',
  'business',
  'wellness',
  'entertainment',
  'arts',
  'music',
  'special',
];
