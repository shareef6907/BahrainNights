#!/usr/bin/env python3
"""
Patch madmom for modern Python.

madmom 0.16.1 was released in 2018 and targets Python 3.6/3.7. Two
module-level incompatibilities stop it importing on Python 3.10+:

  1. `from collections import MutableSequence` - the ABCs moved to
     `collections.abc` in Python 3.3 and the aliases were removed in 3.10.
     madmom/processors.py and madmom/utils.py use it.

  2. `from collections import Sequence` - same move, same removal.

The patch rewrites those imports in place. It is applied by
scripts/dj/setup_env.sh after the pip install, and it is idempotent.

This is the same class of fix as the pkg_resources shim: madmom is
unmaintained, and this machine only has Python 3.12+, so the two
incompatible import lines are rewritten rather than the whole toolchain
being pinned back to a Python that no longer exists here.

Run: python3 scripts/dj/patch_madmom.py [<site-packages path>]
"""
import os
import re
import sys


# (file, old import, new import)
PATCHES = [
    (
        'madmom/processors.py',
        'from collections import MutableSequence',
        'from collections.abc import MutableSequence',
    ),
    (
        'madmom/utils.py',
        'from collections import MutableSequence',
        'from collections.abc import MutableSequence',
    ),
    # numpy 1.24 made np.asarray reject a ragged list without an explicit
    # dtype. madmom builds `results` as a list of (path, score) tuples whose
    # paths have different lengths, so it needs dtype=object.
    (
        'madmom/features/downbeats.py',
        'best = np.argmax(np.asarray(results)[:, 1])',
        'best = np.argmax(np.asarray(results, dtype=object)[:, 1])',
    ),
]


def find_site_packages() -> str:
    for entry in sys.path:
        candidate = os.path.join(entry, 'madmom')
        if os.path.isdir(candidate):
            return entry
    raise SystemExit(
        'madmom is not importable from this interpreter. Install it first:\n'
        '  pip install --no-build-isolation madmom'
    )


def main() -> None:
    root = sys.argv[1] if len(sys.argv) > 1 else find_site_packages()
    print('=== PATCHING madmom FOR MODERN PYTHON ===')
    print('  site-packages:', root)
    print('')

    changed = 0
    for rel, old, new in PATCHES:
        path = os.path.join(root, rel)
        if not os.path.exists(path):
            print('  SKIP  %-28s (not present)' % rel)
            continue
        with open(path, 'r', encoding='utf-8') as fh:
            text = fh.read()
        if new in text:
            print('  OK    %-28s (already patched)' % rel)
            continue
        if old not in text:
            print('  SKIP  %-28s (pattern not found)' % rel)
            continue
        with open(path, 'w', encoding='utf-8') as fh:
            fh.write(text.replace(old, new))
        print('  PATCH %-28s  %s -> %s' % (rel, old, new))
        changed += 1

    print('')
    print('  files changed:', changed)


if __name__ == '__main__':
    main()
