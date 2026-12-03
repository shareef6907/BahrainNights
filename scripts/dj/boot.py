"""
Bootstrap the DJ analyser environment.

Two problems are solved here, both of them environment quirks rather than
code:

1. madmom 0.16.1 does `import pkg_resources` at module scope, and
   setuptools 81+ removed pkg_resources. The shim in
   scripts/dj/pkg_resources_shim.py provides the one attribute madmom
   touches, so the venv does not have to be pinned back to setuptools 80.

2. madmom was built against numpy 1.x and fails on numpy 2.x in a few
   places. Importing madmom BEFORE numpy is imported lets numpy 2's
   compatibility path pick the right symbols.

Import this module FIRST, before anything else touches numpy or madmom.

    import boot  # noqa: F401  (from scripts/dj)
"""

import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))

if _HERE not in sys.path:
    sys.path.insert(0, _HERE)


def _install_pkg_resources_shim() -> None:
    """Provide pkg_resources if setuptools no longer ships it."""
    try:
        import pkg_resources  # noqa: F401

        return
    except ImportError:
        pass

    try:
        import pkg_resources_shim

        sys.modules['pkg_resources'] = pkg_resources_shim
    except ImportError:
        pass


def _install_numpy2_compat() -> None:
    """Restore the numpy scalar aliases madmom still uses.

    numpy 2 removed np.float, np.int, np.bool, np.object and np.str.
    madmom 0.16.1 (2018) uses all of them. The shim puts them back,
    pointing at the same builtins numpy 1.20 pointed them at.
    """
    try:
        import numpy2_compat  # noqa: F401
    except ImportError:
        pass


def _import_madmom_first() -> None:
    """Import madmom after the shims, so it sees a numpy it understands."""
    try:
        import madmom  # noqa: F401
    except Exception:
        # The error is reported by the caller; a partial import is fine
        # here because the caller wants the real traceback.
        pass


_install_pkg_resources_shim()
_install_numpy2_compat()
_import_madmom_first()
