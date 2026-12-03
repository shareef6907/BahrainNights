"""
A minimal `pkg_resources` shim.

madmom 0.16.1 does `import pkg_resources` at module scope, but
setuptools 81+ REMOVED pkg_resources from the stdlib-ish install. madmom
uses it for exactly one thing - reading its own version - so a tiny shim
is enough and it avoids pinning the whole venv back to setuptools 80.

This module is placed on sys.path by scripts/dj/boot.py BEFORE madmom is
imported.

Only the attributes madmom touches are provided.
"""

from typing import Any, Dict, Optional

__version__ = '0.16.1'


class DistributionNotFound(Exception):
    """Raised when a distribution cannot be found."""


class Distribution:
    """The tiny slice of the distribution API that madmom uses."""

    def __init__(self, project_name: str, version: str) -> None:
        self.project_name = project_name
        self.version = version

    def __repr__(self) -> str:
        return 'Distribution(%s %s)' % (self.project_name, self.version)


_DISTRIBUTIONS: Dict[str, Distribution] = {
    'madmom': Distribution('madmom', __version__),
}


def get_distribution(dist: Any) -> Distribution:
    """Return the named distribution, or raise DistributionNotFound."""
    name = getattr(dist, 'project_name', dist)
    if isinstance(name, str):
        for key, value in _DISTRIBUTIONS.items():
            if key == name or key.lower() == name.lower():
                return value
    raise DistributionNotFound(str(name))


def require(*args: Any, **kwargs: Any) -> Distribution:
    """Compatibility shim - returns the requested distribution."""
    if args:
        return get_distribution(args[0])
    raise DistributionNotFound('no distribution requested')


def resource_filename(package_or_requirement: Any, resource_name: str) -> str:
    """Compatibility shim - madmom does not call this in our path."""
    import os

    module = __import__(
        str(package_or_requirement), globals(), locals(), ['__file__'], 0
    )
    parts = resource_name.split('/')
    base = os.path.dirname(os.path.abspath(module.__file__))
    return os.path.join(base, *parts)


__all__ = [
    'Distribution',
    'DistributionNotFound',
    'get_distribution',
    'require',
    'resource_filename',
    '__version__',
]
