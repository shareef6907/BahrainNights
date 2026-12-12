import {
  GEMINI_MODEL,
  GEMINI_GENERATION_CONFIG,
  getGoogleStatus,
  isTruncated,
} from '@/lib/gemini-model';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

/*
 * THE MODEL AND THE TOKEN BUDGET live in one shared module, so this
 * service and the `/api/ai/generate-description` route cannot drift.
 *
 * It was `gemini-2.0-flash-exp` - an EXPERIMENTAL model, which Google
 * has since retired - and then `gemini-2.5-flash`, which is retired
 * too. A retired model is refused with a 404, and it says so in the
 * message.
 *
 * The budget matters just as much: this model THINKS by default, and
 * the old budget of 200 tokens was almost entirely thinking, so the
 * description came back empty or cut off mid-sentence.
 */
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export interface RewriteResult {
  success: boolean;
  description?: string;
  error?: string;
}

export async function rewriteDescription(
  title: string,
  description: string | null,
  venue: string | null
): Promise<RewriteResult> {
  if (!GEMINI_API_KEY) {
    return { success: false, error: 'GEMINI_API_KEY not configured' };
  }

  // If no title, we can't generate anything useful
  if (!title || title.trim().length < 3) {
    return { success: false, error: 'Title is required to generate description' };
  }

  const hasDescription = description && description.trim().length >= 10;

  // Different prompts based on whether we have an existing description
  const prompt = hasDescription
    ? `Rewrite this event description for a tourism website. Make it engaging, clear, and informative. 2-3 sentences max. Remove any garbage text, CSS, or formatting errors.

Title: ${title}
Original description: ${description}
Location: ${venue || 'Bahrain'}

Return only the rewritten description, nothing else.`
    : `Write a short, engaging description for this event in Bahrain. Make it informative and inviting for tourists. 2-3 sentences max.

Event: ${title}
Venue: ${venue || 'Bahrain'}

Return only the description, nothing else.`;

  try {
    const response = await fetch(`${GEMINI_URL}?key=${GEMINI_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: GEMINI_GENERATION_CONFIG,
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      const theStatus = response.status;
      const theMessage = errorData.error?.message || response.statusText;

      /*
       * THE STATUS DECIDES, NOT THE MESSAGE.
       *
       * A retired model is a 404, and it says so in the message. A
       * billing failure is a 402. A rate limit is a 429 - and only a
       * 429.
       */
      if (theStatus === 404) {
        return {
          success: false,
          error:
            `The AI model "${GEMINI_MODEL}" is no longer available and needs updating. ` +
            `Set GEMINI_MODEL to a model this Google AI Studio project can call.`,
        };
      }
      if (theStatus === 402) {
        return {
          success: false,
          error:
            'The AI service has no prepaid credit left. The Google AI Studio project for this key needs a top-up.',
        };
      }
      if (theStatus === 429) {
        return {
          success: false,
          error: 'The AI service is temporarily rate limited. Please try again in a minute.',
        };
      }

      return { success: false, error: `Gemini API error (${theStatus}): ${theMessage}` };
    }

    const data = await response.json();

    if (!data.candidates || !data.candidates[0]?.content?.parts?.[0]?.text) {
      return { success: false, error: 'Invalid response from Gemini' };
    }

    /*
     * A TRUNCATED ANSWER IS A FAILURE.
     *
     * `finishReason: MAX_TOKENS` means the budget ran out mid
     * sentence. A half-written description must never be stored as
     * if it were complete.
     */
    const theFinishReason = data.candidates[0].finishReason;
    if (isTruncated(theFinishReason)) {
      return {
        success: false,
        error:
          'The AI service ran out of output budget and the description was cut off. The model budget needs raising.',
      };
    }

    const rewrittenText = data.candidates[0].content.parts[0].text.trim();
    return { success: true, description: rewrittenText };
  } catch (error) {
    console.error('Gemini rewrite error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function rewriteMultipleDescriptions(
  items: Array<{ id: string; title: string; description: string | null; venue: string | null }>
): Promise<Array<{ id: string; result: RewriteResult }>> {
  const results: Array<{ id: string; result: RewriteResult }> = [];

  // Process sequentially to avoid rate limits
  for (const item of items) {
    const result = await rewriteDescription(item.title, item.description, item.venue);
    results.push({ id: item.id, result });

    // Small delay between requests to avoid rate limiting
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  return results;
}
