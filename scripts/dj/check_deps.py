#!/usr/bin/env python3
"""Report which audio-analysis libraries are importable.

Run: python3 scripts/dj/check_deps.py
"""
import importlib

MODULES = [
    'numpy',
    'scipy',
    'soundfile',
    'librosa',
    'madmom',
    'torch',
    'essentia',
    'pyloudnorm',
    'rubberband',
]


def main() -> None:
    print('=== THE AUDIO STACK ===')
    for name in MODULES:
        try:
            mod = importlib.import_module(name)
            version = getattr(mod, '__version__', '?')
            print('  %-14s OK      %s' % (name, version))
        except Exception:
            print('  %-14s MISSING' % name)
    print('')

    try:
        import torch
        print('  torch MPS available:', torch.backends.mps.is_available())
    except Exception:
        print('  torch MPS available: unknown (torch not importable)')
    print('')


if __name__ == '__main__':
    main()
