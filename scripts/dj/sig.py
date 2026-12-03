#!/usr/bin/env python3
"""Print a class's __init__ signature and docstring.

Run: python3 scripts/dj/sig.py madmom.features.downbeats.DBNDownBeatTrackingProcessor
"""
import importlib
import inspect
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import boot  # noqa: E402,F401


def main() -> None:
    for dotted in sys.argv[1:]:
        module_name, _, class_name = dotted.rpartition('.')
        mod = importlib.import_module(module_name)
        cls = getattr(mod, class_name)
        print('=== %s ===' % dotted)
        try:
            print('  signature:', inspect.signature(cls.__init__))
        except (TypeError, ValueError):
            print('  signature: (not introspectable)')
        doc = inspect.getdoc(cls) or ''
        for line in doc.split('\n')[:40]:
            print('  ' + line)
        print('')


if __name__ == '__main__':
    main()
