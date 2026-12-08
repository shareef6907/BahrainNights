/**
 * THE SOURCE URL, WHEN THE SOURCE RECYCLES IT.
 *
 * THE PROBLEM
 * -----------
 * Platinumlist does not always give an event a URL of its own. When an
 * event is renamed, the old listing's URL is pointed at the NEW event,
 * and the old event keeps the URL it had in our database until we sync.
 *
 * That produced this on 8 December 2026:
 *
 *   our row 109782   source_url = .../event-tickets/kpw-underground
 *                    "KPW Underground 11 in Bahrain", 13 Nov, already
 *                    finished, correctly hidden
 *
 *   the API's 110247 source_url = .../event-tickets/kpw-underground
 *                    "KPW Great National Bash in Bahrain", 31 Dec, on
 *                    sale
 *
 * So when the sync wrote 110247 it hit:
 *
 *   duplicate key value violates unique constraint "events_source_url_unique"
 *
 * and the event never reached the site.
 *
 * THE RULE
 * --------
 * The URL belongs to the event that currently OWNS it upstream. So when
 * a row's source_url is now held by a DIFFERENT source_event_id, the
 * other row gives it up:
 *
 *   - if the other row is FINISHED, its URL is cleared. It keeps its
 *     page - it is hidden and inactive - but it no longer claims a URL
 *     that belongs to somebody else.
 *   - if the other row is still UPCOMING, it is left alone and the
 *     conflict is reported. Two live events cannot share one URL, and
 *     which of them the organiser means is not ours to guess.
 *
 * IT IS SAFE TO CLEAR A FINISHED ROW'S URL
 * -----------------------------------------
 * A finished event is hidden and inactive. It does not render on any
 * listing. The only thing the URL is for is the "Get Tickets" link, and
 * a finished event's tickets are not for sale - the URL it points at is
 * now a different event entirely, so keeping it would send a visitor
 * from a dead listing to a live one that they did not choose.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface UrlReleaseResult {
  /** The row whose URL was released, if one was. */
  releasedId: string | null;
  /** The row that was left alone because it is still upcoming. */
  blockedBy: string | null;
}

/**
 * Release a source URL that the source has given to somebody else.
 *
 * @param supabase   the service-role client
 * @param sourceUrl  the URL the event now owns upstream
 * @param ourEventId the row that is claiming the URL
 * @param today      YYYY-MM-DD, for the "is it finished" test
 */
export async function releaseStaleSourceUrl(
  supabase: SupabaseClient,
  sourceUrl: string | null,
  ourEventId: string | null,
  today: string
): Promise<UrlReleaseResult> {
  if (!sourceUrl || !ourEventId) return { releasedId: null, blockedBy: null };

  const { data: holders, error } = await supabase
    .from('events')
    .select('id,source_event_id,start_date,end_date,status,is_hidden,is_active')
    .eq('source_url', sourceUrl)
    .neq('id', ourEventId)
    .limit(5);

  if (error) {
    console.error('Error checking the source URL holder:', error.message);
    return { releasedId: null, blockedBy: null };
  }

  for (const holder of holders || []) {
    const endsOn = holder.end_date || holder.start_date;

    // Still upcoming - two live events cannot share one URL, and which
    // one the organiser means is not ours to guess.
    if (endsOn && endsOn >= today) {
      return { releasedId: null, blockedBy: holder.id };
    }

    // Finished. It keeps its page, but it gives up the URL, because
    // upstream the URL now belongs to a different event.
    const { error: updateError } = await supabase
      .from('events')
      .update({
        source_url: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', holder.id);

    if (updateError) {
      console.error('Error releasing the stale source URL:', updateError.message);
      return { releasedId: null, blockedBy: null };
    }

    return { releasedId: holder.id, blockedBy: null };
  }

  return { releasedId: null, blockedBy: null };
}
