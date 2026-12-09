#!/usr/bin/env python3
"""
WHAT IS ON ZENODO, FOR THE TWO GIANTSTEPS RECORDS.

No account is needed to read a Zenodo record. This only READS the
public record metadata and the file list, with the checksums Zenodo
publishes.

Usage: python3 scripts/dj/zenodo_records.py [record id ...]
"""
import json
import sys
import urllib.request

RECORDS = ['1095691', '1101082']


def fetch(record_id: str) -> dict:
    url = 'https://zenodo.org/api/records/%s' % record_id
    request = urllib.request.Request(
        url, headers={'User-Agent': 'bahrainnights-dj-harness/1.0'}
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read().decode('utf-8'))


def main() -> None:
    records = sys.argv[1:] or RECORDS
    for record_id in records:
        print('=' * 78)
        try:
            data = fetch(record_id)
        except Exception as error:
            print('ZENODO %s: FAILED - %s' % (record_id, error))
            print('')
            continue

        metadata = data.get('metadata', {})
        print('ZENODO RECORD %s' % record_id)
        print('  title   : %s' % metadata.get('title'))
        print('  license : %s' % (metadata.get('license') or {}).get('id'))
        print('  published: %s' % metadata.get('publication_date'))
        print('  doi     : %s' % data.get('doi'))
        print('')
        print('  FILES')
        for entry in data.get('files', []):
            print('    %-44s %14s bytes' % (entry.get('key'), entry.get('size')))
            print('      checksum: %s' % entry.get('checksum'))
            link = entry.get('links', {}).get('self')
            if link:
                print('      url     : %s' % link)
        print('')


if __name__ == '__main__':
    main()
