#!/usr/bin/env python3
"""Print the exact import error for a module, rather than just OK/MISSING.

Run: python3 scripts/dj/why_missing.py madmom
"""
import importlib
import sys
import traceback


def main() -> None:
    if len(sys.argv) < 2:
        print('usage: why_missing.py <module> [<module> ...]')
        raise SystemExit(2)
    for name in sys.argv[1:]:
        print('=== %s ===' % name)
        try:
            importlib.import_module(name)
            print('  OK')
        except Exception:
            traceback.print_exc()
        print('')


if __name__ == '__main__':
    main()
