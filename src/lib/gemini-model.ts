/**
 * THE MODEL, THE BUDGET, AND HOW A FAILURE IS REPORTED.
 *
 * Three things, all proved against the production key.
 *
 * ---------------------------------------------------------------------------
 * 1. THE MODEL
 * ---------------------------------------------------------------------------
 *
 * `gemini-2.5-flash` is RETIRED. Google says so:
 *
 *     "This model models/gemini-2.5-flash is no longer available to new
 *      users. Please update your code to use models/gemini-3.5-flash-lite
 *      for the latest features and improvements."
 *
 * The 404 looked like a quota error for a day, because the catch
 * matched on message SUBSTRINGS. It is fixed below by keying off the
 * NUMERIC STATUS.
 *
 * `gemini-3.5-flash` is used, not `gemini-3.5-flash-lite`. Lite is
 * tuned for cost and latency; this endpoint writes venue and event
 * descriptions that paying clients read, and quality matters more than
 * a fraction of a cent.
 *
 * It is PINNED, and it is not an alias. `gemini-flash-latest` is an
 * alias that moves under us, which is how behaviour changes silently.
 *
 * ---------------------------------------------------------------------------
 * 2. THE TOKEN BUDGET
 * ---------------------------------------------------------------------------
 *
 * `gemini-3.5-flash` THINKS by default. On the old budget of 500
 * tokens it spent 478 on thinking and 18 on the answer, and came back
 * with `finishReason: MAX_TOKENS` - a description TRUNCATED MID
 * SENTENCE. That would have shipped half-written descriptions to
 * clients.
 *
 * Measured, with the production key:
 *
 *     maxOutputTokens: 500    the thoughts spent: 478  the answer: 18
 *                             the finish reason : MAX_TOKENS   <<<< TRUNCATED
 *     maxOutputTokens: 1000   the thoughts spent: 605  the answer: 43
 *                             the finish reason : STOP
 *     maxOutputTokens: 2000   the thoughts spent: 816  the answer: 34
 *                             the finish reason : STOP
 *
 * So the budget is raised to 1000, which is the smallest one measured
 * to finish properly with a margin above the thinking cost.
 *
 * ---------------------------------------------------------------------------
 * 3. HOW A FAILURE IS REPORTED
 * ---------------------------------------------------------------------------
 *
 * Keyed off the NUMERIC STATUS, never off a message substring.
 *
 * The old catch matched `error.message.includes('rate')`, and the word
 * "rate" is inside `...flash:geneRATEContent:` in the URL inside the
 * SDK's error message. So a retired model was reported as a transient
 * rate limit, and "wait a minute" was the advice - for a day.
 *
 * The status is a number and it is unambiguous:
 *
 *     404  the model is retired or does not exist for this key
 *     402  the account has no prepaid credit
 *     429  genuinely rate limited
 *     401  the key is wrong
 *
 * And a truncated answer is a FAILURE, not a short description. The
 * finish reason is checked, because a MAX_TOKENS answer is half a
 * sentence and it must never reach a client.
 */

/**
 * THE MODEL.
 *
 * Pinned, and overridable so it can be moved on again without a code
 * change.
 */
export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';

/**
 * THE TOKEN BUDGET.
 *
 * The model spends 478-816 tokens thinking before it answers, so the
 * budget has to cover the thinking as well as the answer. At 500 the
 * answer was cut off mid-sentence.
 */
export const GEMINI_MAX_OUTPUT_TOKENS = Number(
  process.env.GEMINI_MAX_OUTPUT_TOKENS || 1000
);

/**
 * THE GENERATION CONFIGURATION.
 *
 * One place, so the route and the service cannot drift.
 */
export const GEMINI_GENERATION_CONFIG = {
  temperature: 0.7,
  topK: 40,
  topP: 0.95,
  maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
} as const;

/**
 * THE STATUS GOOGLE SENT.
 *
 * The SDK puts it on the error as `status`. It is a number, and it is
 * the only reliable signal.
 */
export function getGoogleStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const theStatus = (error as { status?: unknown }).status;
  const theNumber = typeof theStatus === 'number' ? theStatus : Number(theStatus);
  return Number.isFinite(theNumber) && theNumber > 0 ? theNumber : undefined;
}

/**
 * WAS THE ANSWER TRUNCATED?
 *
 * `finishReason: MAX_TOKENS` means the model ran out of budget
 * mid-sentence. That is a failure, not a short description, and it
 * must never be shown to a client as if it were complete.
 */
export function isTruncated(finishReason: unknown): boolean {
  return (
    finishReason === 'MAX_TOKENS' ||
    (typeof finishReason === 'string' && finishReason.includes('MAX_TOKENS'))
  );
}
