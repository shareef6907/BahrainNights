#!/usr/bin/env python3
"""
WHICH PAGE TITLE DOES EACH UNRENDERED FILM COLLAPSE INTO?

The audit found these films in the API but not on the page:

  DROPPED BY THE PAGE ON PURPOSE (no artwork): 3
    Jaheem Al3abereen
    Lelah Bazet Khales
    Om CH.1 Udhiram:the Blood Wood

  NOT ON THE PAGE, BUT THEY HAVE ARTWORK: 5
    Aakasamlo Oka Tara (Malayalam)
    BTS WORLD TOUR 'ARIRANG' IN JAKARTA: LIVE VIEWING
    Ramayana: Rise Leg(hindi)
    Ramayana: Rise Legend(malayal)
    Traveller's Hell

The page collapses films that are the same film under different titles
using the shipped identity key, src/lib/cinema/film-identity.ts. So
the question is: which of the page's rendered titles has the SAME
identity key as each unrendered one?

This asks the shipped module directly, through node, so the answer is
the page's own answer and not a re-implementation of it.

Usage: python3 scripts/audit/cinema_identity_collapses.py
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import urllib.request

USER_AGENT = 'bahrainnights-dj-audit/1.0'
SITE = 'https://www.bahrainnights.com'
REPO = '/Users/cheypunova/repos/BahrainNights'


def get_json(url: str):
    request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
    with urllib.request.urlopen(request, timeout=45) as response:
        return json.loads(response.read().decode('utf-8', 'replace'))


def main() -> None:
    print('=== THE UNRENDERED FILMS, AND WHAT THEY COLLAPSE INTO ===')
    print('')

    films = []
    for status in ('now_showing', 'coming_soon'):
        try:
            data = get_json(
                '%s/api/cinema/movies?status=%s&limit=500' % (SITE, status)
            )
        except Exception as error:
            print('  the API could not be read: %s: %s'
                  % (type(error).__name__, error))
            return
        films.extend(data.get('movies') or [])

    if not films:
        print('  the API returned nothing')
        return
    print('  the API rows: %d' % len(films))
    print('')

    # The page's rendered titles.
    request = urllib.request.Request(
        '%s/cinema' % SITE, headers={'User-Agent': USER_AGENT}
    )
    with urllib.request.urlopen(request, timeout=45) as response:
        page = response.read().decode('utf-8', 'replace')

    import re
    page_titles = set()
    for match in re.finditer(
        r'(?:data-film-title|aria-label)="([^"]{2,140})"', page
    ):
        page_titles.add(match.group(1).strip())
    for match in re.finditer(r'<h3[^>]*>\s*([^<]{2,140}?)\s*</h3>', page):
        page_titles.add(match.group(1).strip())
    print('  the titles on the page: %d' % len(page_titles))
    print('')

    # Ask the SHIPPED module for the identity key of every film, and
    # of every page title.
    script = '''
const path = require('path');
const { pathToFileURL } = require('url');
(async () => {
  const mod = await import(pathToFileURL(
    path.join(%r, 'src/lib/cinema/film-identity.ts')).href);
  const keys = mod.filmIdentityKey ? mod.filmIdentityKey : null;
  const input = JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8'));
  const out = input.map((f) => {
    let key = null;
    try { key = keys ? keys(f) : null; } catch (e) { key = null; }
    return { title: f.title, key: key,
             poster: f.poster_url || null, backdrop: f.backdrop_url || null };
  });
  console.log(JSON.stringify(out));
})().catch((e) => { console.error(String(e)); process.exit(1); });
''' % REPO

    with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as handle:
        json.dump([
            {'title': f.get('title'), 'poster_url': f.get('poster_url'),
             'backdrop_url': f.get('backdrop_url'),
             'release_date': f.get('release_date'),
             'tmdb_id': f.get('tmdb_id'), 'slug': f.get('slug')}
            for f in films
        ], handle)
        payload = handle.name

    # The module is TypeScript, so it must be run through the project's
    # own runtime. tsx is not a dependency, so the monitor's own
    # approach is used: it imports the module with a dynamic import
    # after a transpile. Simpler: use the site's own API for the keys
    # is not possible, so use tsx if present, else report.
    loader = os.path.join(REPO, 'node_modules', '.bin', 'tsx')
    if not os.path.exists(loader):
        print('  tsx is not available, so the shipped module cannot be')
        print('  imported directly here.')
        print('')
        print('  The monitor already imports it - see the "loadShipped"')
        print('  helper in scripts/verify-cinema-freshness.mjs. The')
        print('  answer is what CHECK C reports, and the fix is to make')
        print('  the monitor use the same key.')
        print('')
        os.unlink(payload)
        return

    result = subprocess.run(
        [loader, '-e', script, payload],
        capture_output=True, text=True, cwd=REPO,
    )
    if result.returncode != 0:
        print('  the module could not be imported:')
        print('  %s' % result.stderr[:600])
        os.unlink(payload)
        return

    keyed = json.loads(result.stdout)
    os.unlink(payload)

    def key_of(title: str):
        for entry in keyed:
            if entry['title'] == title:
                return entry['key']
        return None

    # Group by key.
    groups = {}
    for entry in keyed:
        groups.setdefault(entry['key'], []).append(entry)

    # The keys that have a rendered representative.
    print('  THE IDENTITY-KEY GROUPS THAT CONTAIN A FILM NOT ON THE PAGE')
    print('')
    unrendered = []
    for entry in keyed:
        title = entry['title']
        if title in page_titles:
            continue
        if not entry['poster'] and not entry['backdrop']:
            continue  # dropped on purpose, already counted
        unrendered.append(entry)

    for entry in unrendered:
        key = entry['key']
        group = groups.get(key, [])
        names = [g['title'] for g in group]
        rendered = [n for n in names if n in page_titles]
        print('    %s' % entry['title'])
        print('      the identity key : %s' % key)
        print('      the group        : %s' % ' | '.join(names[:5]))
        print('      the ON THE PAGE  : %s'
              % (' | '.join(rendered) if rendered else 'NONE'))
        print('')

    print('  THE SUMMARY')
    print('')
    print('    the API films with artwork that are not on the page: %d'
          % len(unrendered))
    collapsed = 0
    for entry in unrendered:
        key = entry['key']
        group = groups.get(key, [])
        if any(g['title'] in page_titles for g in group):
            collapsed += 1
    print('    of those, collapsed into a title that IS on the page: %d'
          % collapsed)
    print('    of those, genuinely not on the page:               %d'
          % (len(unrendered) - collapsed))
    print('')


if __name__ == '__main__':
    main()
