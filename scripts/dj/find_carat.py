#!/usr/bin/env python3
"""
FIND THE CANDOMBE ANNOTATIONS.

The candombe recordings on candombeando.uy are audio inside MP4
video. The brief says the candombe dataset carries beat and downbeat
annotations, and the project's own toolbox - "carat" - is the place
machine-readable annotations would live.

This searches GitHub for the carat repository and for any candombe
annotation repository, and prints what it finds.

Usage: python3 scripts/dj/find_carat.py
"""
import json
import urllib.parse
import urllib.request


def api(path: str) -> object:
    url = 'https://api.github.com/%s' % path
    request = urllib.request.Request(
        url,
        headers={
            'User-Agent': 'bahrainnights-dj-harness/1.0',
            'Accept': 'application/vnd.github+json',
        },
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read().decode('utf-8'))


def search(query: str) -> None:
    print('--- %s ---' % query)
    try:
        data = api('search/repositories?q=%s&per_page=8'
                   % urllib.parse.quote(query))
    except Exception as error:
        print('  FAILED: %s' % error)
        print('')
        return
    for item in data.get('items', [])[:8]:
        print('  %-44s %s' % (item.get('full_name'), item.get('description')))
    print('')


def main() -> None:
    for query in ['carat rhythm analysis candombe',
                  'carat computer aided rhythm analysis',
                  'candombe annotations downbeat labels']:
        search(query)

    # The users who publish the candombe work.
    print('=== THE ORGS AND USERS ===')
    for who in ['maturano', 'urinieto', 'fcg旧的', 'jorge-urinieto']:
        try:
            data = api('users/%s/repos?per_page=20' % who)
            print('  %s:' % who)
            for item in data:
                name = item.get('name') or ''
                if name:
                    print('    %-42s %s' % (item.get('full_name'), name))
        except Exception as error:
            print('  %s: %s' % (who, error))
    print('')


if __name__ == '__main__':
    main()
