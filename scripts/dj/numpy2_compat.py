"""
numpy 2 compatibility shim.

madmom 0.16.1 (2018) uses the numpy scalar aliases that numpy 1.20
deprecated and numpy 2.0 REMOVED:

    np.float   -> the builtin float
    np.int     -> the builtin int
    np.bool    -> the builtin bool
    np.object  -> the builtin object
    np.str     -> the builtin str

numpy 2 raises `AttributeError: module 'numpy' has no attribute 'float'`
for every one of them.

Rather than editing a dozen madmom files, the aliases are restored on the
numpy module at import time. It is a contained, well-understood shim: the
aliases map to the exact builtins numpy 1.20 pointed them at, so the
behaviour is identical to the numpy 1.x madmom was written against.

This is the same class of fix as the pkg_resources shim: madmom is
unmaintained and this machine only has Python 3.12+, so the incompatible
surface is adapted rather than the toolchain being pinned back to a
Python that no longer exists here.

Import this BEFORE madmom.
"""

import numpy as _np

# The aliases numpy 1.20 deprecated, and the builtins they pointed at.
_ALIASES = {
    'float': float,
    'int': int,
    'bool': bool,
    'object': object,
    'str': str,
    'complex': complex,
    'unicode': str,
    'long': int,
}

_installed = []
for _name, _builtin in _ALIASES.items():
    # `hasattr` on a numpy alias triggers a FutureWarning about the
    # attribute being reintroduced as a numpy scalar, so the module
    # dictionary is checked directly instead.
    if _name not in _np.__dict__:
        setattr(_np, _name, _builtin)
        _installed.append(_name)

__all__ = ['_installed']
