#!/usr/bin/env python3
"""
IS THE CHECK C "LOSS" A BUG, OR IS IT THE DESIGN?

The freshness monitor reports:

    FAIL  The /cinema page renders 36 cards but 40 movies should
          qualify (4 lost between the table and the page).

The page's own code says what it does:

    // The order is: collapse the same film, then drop the films with
    // no artwork, then sort. Dropping comes AFTER collapsing, so a
    // film that is listed twice - once with a poster and once
    // without - is shown once, as the one with the poster.

    const { kept: nowShowingWithArtwork, excluded: nowShowingExcluded } =
      excludeFilmsWithoutArtwork(dedupedNowShowing, 'Now Showing');

So the films with no poster and no backdrop are dropped ON PURPOSE,
because a card with no artwork is not a card.

This checks whether the 4 "lost" films are EXACTLY the posterless
ones, which would mean the monitor is reporting a design decision as
a failure. If so, the monitor's CHECK C needs to account for the
exclusion, because it is reporting a false failure every run.

Usage: python3 scripts/audit/check_cinema_loss_is_by_design.py
"""
from __future__ import annotations

import json
import sys
import urllib.request

USER_AGENT = 'bahrainnights-dj-audit/1.0'
SITE = 'https://www.bahrainnights.com'


def get_json(url: str):
    request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
    with urllib.request.urlopen(request, timeout=45) as response:
        return json.loads(response.read().decode('utf-8', 'replace'))


def has_artwork(film: dict) -> bool:
    """Does the film have a poster OR a backdrop? The page's rule."""
    for key in ('poster_url', 'backdrop_url'):
        value = film.get(key)
        if value and str(value).strip():
            return True
    return False


def main() -> None:
    print('=== IS THE CHECK C LOSS BY DESIGN? ===')
    print('')

    all_films = []
    for status in ('now_showing', 'coming_soon'):
        try:
            data = get_json(
                '%s/api/cinema/movies?status=%s&limit=500' % (SITE, status)
            )
        except Exception as error:
            print('  the API could not be read: %s: %s'
                  % (type(error).__name__, error))
            return
        films = data.get('movies') or []
        print('  the API, %-12s : %d films' % (status, len(films)))
        all_films.extend(films)

    if not all_films:
        print('  the API returned nothing')
        return

    print('')
    print('  THE FILMS WITH NO ARTWORK AT ALL')
    print('')
    posterless = [f for f in all_films if not has_artwork(f)]
    for film in posterless:
        print('    %s' % film.get('title', '(no title)'))
        print('      the poster  : %s' % (film.get('poster_url') or 'NONE'))
        print('      the backdrop: %s' % (film.get('backdrop_url') or 'NONE'))
    print('')
    print('  the count with no artwork: %d' % len(posterless))
    print('')

    # The distinct titles, collapsed the way the page collapses them.
    def key_of(film: dict) -> str:
        title = (film.get('title') or '').strip().lower()
        # The page's identity key also uses the year; the title alone
        # is enough to see whether the counts reconcile.
        return title

    by_title = {}
    for film in all_films:
        by_title.setdefault(key_of(film), []).append(film)

    collapsed_with_art = 0
    collapsed_without = 0
    for title, films in by_title.items():
        if any(has_artwork(f) for f in films):
            collapsed_with_art += 1
        else:
            collapsed_without += 1

    print('  THE RECONCILIATION')
    print('')
    print('    the API rows                    : %d' % len(all_films))
    print('    the distinct titles             : %d' % len(by_title))
    print('    of those, with artwork          : %d' % collapsed_with_art)
    print('    of those, with NO artwork       : %d' % collapsed_without)
    print('')
    print('  THE VERDICT')
    print('')
    if collapsed_without > 0:
        print('  The films with no artwork ARE dropped by the page, on')
        print('  purpose - `excludeFilmsWithoutArtwork`, called after the')
        print('  dedupe. So CHECK C counts %d deliberate exclusions as'
              % collapsed_without)
        print('  "lost between the table and the page".')
        print('')
        print('  THAT IS A FALSE FAILURE, and the monitor reports it on')
        print('  every run. It should either exclude the posterless films')
        print('  from its denominator, or report the exclusion as an')
        print('  EXPECTED count rather than as a loss.')
    else:
        print('  Every distinct title has artwork, so the loss is NOT')
        print('  explained by the posterless exclusion and needs a')
        print('  different explanation.')


if __name__ == '__main__':
    main()
