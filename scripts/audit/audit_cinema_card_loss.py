#!/usr/bin/env python3
"""
WHY DOES THE /cinema PAGE RENDER 36 CARDS WHEN 40 SHOULD QUALIFY?

CHECK C of the freshness monitor reports a loss of 4. The monitor now
uses the SHIPPED identity logic (PR #100), so the number it reports is
the real one - but the loss itself may still be real, and that is a
cinema bug worth knowing about.

This reads the live site's /cinema page and the public films API, and
works out exactly which titles are in the API but not on the page.

The likely causes, in order of how often they happen:
  - a title whose poster is missing, and the page hides those
  - a title that is "coming soon" but the page only shows now-showing
  - a title filtered out by a date window
  - a duplicate that the identity key collapses

Usage: python3 scripts/audit/cinema_card_loss.py
"""
from __future__ import annotations

import json
import re
import sys
import urllib.request

USER_AGENT = 'bahrainnights-dj-audit/1.0'
SITE = 'https://www.bahrainnights.com'


def fetch(url: str) -> str:
    request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
    with urllib.request.urlopen(request, timeout=45) as response:
        return response.read().decode('utf-8', 'replace')


def main() -> None:
    print('=== THE /cinema PAGE AND THE PUBLIC FILMS API ===')
    print('')

    try:
        page = fetch('%s/cinema' % SITE)
    except Exception as error:
        print('  the page could not be fetched: %s: %s'
              % (type(error).__name__, error))
        return
    print('  the page            : %d bytes' % len(page))

    # The card titles on the page.
    titles = set()
    for match in re.finditer(
        r'(?:data-film-title|aria-label)="([^"]{2,120})"', page
    ):
        titles.add(match.group(1).strip())
    for match in re.finditer(
        r'<h3[^>]*>\s*([^<]{2,120}?)\s*</h3>', page
    ):
        titles.add(match.group(1).strip())
    print('  the titles on the page: %d' % len(titles))

    # The films the API says qualify.
    api_titles = {}
    for url in (
        '%s/api/cinema/movies?status=now_showing&limit=500' % SITE,
        '%s/api/cinema/movies?status=coming_soon&limit=500' % SITE,
    ):
        try:
            raw = fetch(url)
        except Exception:
            continue
        try:
            data = json.loads(raw)
        except Exception:
            continue
        films = data if isinstance(data, list) else (
            data.get('movies') or data.get('films')
            or data.get('data') or []
        )
        if not isinstance(films, list) or not films:
            continue
        for film in films:
            if not isinstance(film, dict):
                continue
            title = film.get('title') or film.get('name')
            if title:
                api_titles[title.strip()] = film
        print('  the API at %s: %d films' % (url.split('/api')[1], len(films)))
        if api_titles:
            break

    print('  the distinct API titles: %d' % len(api_titles))
    print('')

    if not api_titles:
        print('  the API could not be read, so the loss cannot be attributed')
        return

    # Which titles are in the API but not on the page?
    def on_page(title: str) -> bool:
        if title in titles:
            return True
        # The page may render a cleaned-up title.
        cleaned = re.sub(r'\s+', ' ', title).strip()
        return cleaned in titles or cleaned.lower() in {
            t.lower() for t in titles
        }

    missing = [t for t in api_titles if not on_page(t)]
    print('=== THE TITLES IN THE API BUT NOT ON THE PAGE ===')
    print('')

    # Separate the ones that have NO ARTWORK (dropped by the page on
    # purpose) from the ones that DO have artwork (a real loss).
    def has_art(film: dict) -> bool:
        for key in ('poster_url', 'backdrop_url'):
            value = film.get(key)
            if value and str(value).strip():
                return True
        return False

    by_design = [t for t in missing if not has_art(api_titles[t])]
    real_loss = [t for t in missing if has_art(api_titles[t])]

    print('  DROPPED BY THE PAGE ON PURPOSE (no artwork): %d'
          % len(by_design))
    for title in sorted(by_design):
        print('    %s' % title)
    print('')
    print('  A REAL LOSS (it HAS artwork but is not on the page): %d'
          % len(real_loss))
    for title in sorted(real_loss):
        print('    %s' % title)
    print('')

    # For the real losses, find which page title they collapse into.
    if real_loss:
        print('  WHICH PAGE TITLE DO THEY COLLAPSE INTO?')
        print('')
        for title in sorted(real_loss):
            film = api_titles[title]
            print('    %s' % title)
            print('      the tmdb id : %s' % film.get('tmdb_id'))
            print('      the slug    : %s' % film.get('slug'))
            print('      the year    : %s' % (film.get('release_date') or '')[:4])
            print('      the source  : %s' % film.get('cinema_source'))
            # Find the page title with the same tmdb id or slug stem.
            for other, other_film in api_titles.items():
                if other == title:
                    continue
                if other_film.get('tmdb_id') == film.get('tmdb_id'):
                    print('      -> the SAME tmdb id as: %s' % other)
                elif other_film.get('slug') and film.get('slug') and (
                    other_film['slug'].split('-')[0] == film['slug'].split('-')[0]
                ):
                    print('      -> the same slug stem as: %s' % other)
        print('')

    if not missing:
        print('  none - so the loss is a duplicate, not a missing card')
        print('')
        return

    print('  %d titles:' % len(missing))
    for title in sorted(missing):
        film = api_titles[title]
        poster = film.get('posterUrl') or film.get('poster_url') or ''
        status = film.get('status', '')
        print('')
        print('    %s' % title)
        print('      the status : %s' % status)
        print('      the poster : %s' % (poster or 'NONE'))
        print('      the keys   : %s' % ', '.join(sorted(film.keys()))[:150])
    print('')


if __name__ == '__main__':
    main()
