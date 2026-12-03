#!/usr/bin/env bash
#
# CHECK THE DJ ENVIRONMENT AFTER A MOVE.
#
# The worktree was moved out of /tmp, and a venv carries absolute paths
# in its scripts, so it may or may not still work. This checks it
# without assuming.

set -uo pipefail

# The script lives in scripts/dj/, so the worktree is two levels up.
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$HERE" || exit 1

echo "=== THE WORKTREE ==="
echo "  the path : $HERE"
echo "  the branch : $(git branch --show-current)"
echo "  the HEAD  : $(git rev-parse HEAD)"
echo ""

echo "=== THE VENV ==="
if [ ! -d ".venv-aidj" ]; then
  echo "  THERE IS NO VENV HERE"
  echo ""
  echo "  REBUILD IT WITH: bash scripts/dj/setup_env.sh"
  exit 1
fi

echo "  the size : $(du -sh .venv-aidj | cut -f1)"
PY=".venv-aidj/bin/python"
if [ ! -x "$PY" ]; then
  echo "  THE PYTHON BINARY IS MISSING - the venv must be rebuilt"
  exit 1
fi

echo ""
echo "=== THE INTERPRETER ==="
"$PY" --version 2>&1 | head -1
echo ""

echo "=== THE LIBRARIES ==="
"$PY" - <<'PYEOF' 2>&1 | tail -20
import sys
print('  the python      :', sys.version.split()[0])
for name in ['numpy', 'scipy', 'soundfile', 'librosa', 'madmom',
             'essentia', 'pyloudnorm', 'pypdf']:
    try:
        module = __import__(name)
        version = getattr(module, '__version__', '?')
        print('  %-14s: %s' % (name, version))
    except Exception as error:
        print('  %-14s: FAILED - %s' % (name, error))
PYEOF

echo ""
echo "=== THE MADMOM ADAPTATIONS ==="
echo "  these are the four compatibility fixes, all applied by"
echo "  scripts/dj/patch_madmom.py and scripts/dj/boot.py:"
echo "    1. pkg_resources, removed by setuptools 81+"
echo "    2. collections.MutableSequence, moved in Python 3.10"
echo "    3. numpy 2's removed scalar aliases (np.float, np.int, ...)"
echo "    4. numpy 1.24's rejection of ragged np.asarray"
echo ""
if "$PY" scripts/dj/verify_stack.py > /tmp/verify_stack_out.txt 2>&1; then
  echo "  THE STACK VERIFIES:"
  tail -12 /tmp/verify_stack_out.txt
else
  echo "  THE STACK FAILED - and the error is:"
  tail -20 /tmp/verify_stack_out.txt
fi
