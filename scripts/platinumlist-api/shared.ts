/**
 * THE SHARED EVENT MODULES, FOR THE ESM SCRIPTS.
 *
 * THE PROBLEM
 * -----------
 * The Platinumlist sync runs as an ES module:
 *
 *     scripts/platinumlist-api/package.json  { "type": "module" }
 *
 * but the shared modules it needs live in src/, and the ROOT
 * package.json has no "type" field - so src/ is CommonJS:
 *
 *     (no "type" in package.json)  ->  CJS
 *
 * So when an ES module imports a named export from src/, Node cannot
 * see it:
 *
 *     import { classifyEvent } from '@/lib/events/category';
 *
 *     SyntaxError: The requested module '@/lib/events/category'
 *     does not provide an export named 'classifyEvent'
 *
 * That is why the sync died on 7 December. The workflow has been
 * FAILING since then:
 *
 *     47989396115  failure  2026-12-08T04:48:45Z
 *     47845172032  failure  2026-12-07T14:42:53Z
 *     47730959112  failure  2026-12-07T01:44:21Z
 *     47675400853  success  2026-12-06T16:49:48Z   <- the last good one
 *
 * and the site showed a stale snapshot of the feed - 25 events
 * instead of the 64 the feed holds.
 *
 * WHY A WRAPPER, AND NOT A tsconfig FIX
 * -------------------------------------
 * The tsconfig can make the path resolve - `paths: { "@/*": ... }` -
 * but it cannot fix the interop. That is a runtime question: the
 * module is loaded as CJS, and CJS has one export object, not a set
 * of named exports.
 *
 * So the wrapper does what the ES module needs: it imports the CJS
 * module the way CJS wants to be imported, and it re-exports the
 * names the ES module wants to use.
 *
 * IT IS A THIN SHIM. No logic moves. The category rules stay in
 * src/lib/events/category.ts, where the site and the gate read them.
 */
import slugModule from '../../src/lib/slug.js';
import categoryModule from '../../src/lib/events/category.js';
import recurrenceModule from '../../src/lib/events/recurrence.js';
import fieldSanitiserModule from '../../src/lib/events/field-sanitiser.js';
import eventTimesModule from '../../src/lib/utils/event-times.js';

/* THE SLUG. */
export const generateEventSlug = slugModule.generateEventSlug;
export const isUnusableSlug = slugModule.isUnusableSlug;
export const resolveSlugForUpsert = slugModule.resolveSlugForUpsert;
export const transliterate = slugModule.transliterate;
export const slugify = slugModule.slugify;

/* THE CATEGORY. */
export const classifyEvent = categoryModule.classifyEvent;
export const CATEGORY_ALIASES = categoryModule.CATEGORY_ALIASES;
export const KNOWN_EVENT_CATEGORIES = categoryModule.KNOWN_EVENT_CATEGORIES;

/* THE RECURRENCE. */
export const detectRecurrence = recurrenceModule.detectRecurrence;
export const RECURRENCE_PATTERNS = recurrenceModule.RECURRENCE_PATTERNS;

/* THE FIELD SANITISER. */
export const parseSourceTime = fieldSanitiserModule.parseSourceTime;
export const sanitiseVenue = fieldSanitiserModule.sanitiseVenue;

/* THE EVENT TIMES. */
export const resolveEventTimes = eventTimesModule.resolveEventTimes;

/* THE STALE SOURCE URL. */
import releaseStaleSourceUrlModule from '../../src/lib/events/release-stale-source-url.js';
export const releaseStaleSourceUrl =
  releaseStaleSourceUrlModule.releaseStaleSourceUrl;
