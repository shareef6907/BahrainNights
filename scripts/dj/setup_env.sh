#!/usr/bin/env bash
#
# SET UP THE DJ ANALYSER ENVIRONMENT.
#
# Everything here is a REAL blocker on this machine, discovered by running
# it, and each step is reproducible. Do not skip the patches - without
# them madmom does not import.
#
# WHY THE PATCHES EXIST
# ---------------------
# madmom 0.16.1 was released in 2018 and targets Python 3.6/3.7. This
# machine only has Python 3.12+ (3.12, 3.13, 3.14, 3.15 - no 3.9/3.10/3.11
# where madmom works unmodified). Rather than pin the toolchain back to a
# Python that no longer exists here, three small incompatibilities are
# adapted:
#
#   1. `from collections import MutableSequence` - the ABCs moved to
#      collections.abc and the aliases were removed in Python 3.10.
#      Patched in madmom/processors.py.
#
#   2. np.float / np.int / np.bool / np.object / np.str - deprecated in
#      numpy 1.20, REMOVED in numpy 2.0. madmom uses all of them.
#      Restored by scripts/dj/numpy2_compat.py, which puts them back
#      pointing at the same builtins numpy 1.20 pointed them at.
#
#   3. np.asarray(ragged_list) - numpy 1.24 made numpy reject a ragged
#      list without an explicit dtype. madmom builds a list of (path,
#      score) tuples with different-length paths. Patched to dtype=object
#      in madmom/features/downbeats.py.
#
#   4. `import pkg_resources` - setuptools 81+ removed it. Provided by
#      scripts/dj/pkg_resources_shim.py, which supplies the one attribute
#      madmom touches.
#
# Usage: bash scripts/dj/setup_env.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

VENV="${DJ_VENV:-$REPO_ROOT/.venv-aidj}"
PY="${VENV}/bin/python"

echo "=== THE DJ ANALYSER ENVIRONMENT ==="
echo "  repo   : $REPO_ROOT"
echo "  venv   : $VENV"
echo ""

# --- 1. the venv ------------------------------------------------------
if [ ! -x "$PY" ]; then
  echo "--- creating the venv ---"
  # 3.12 is the oldest python here that madmom's dependencies have wheels
  # for, and the one the environment was proven on.
  PY312="$(command -v python3.12 || echo /opt/homebrew/bin/python3.12)"
  "$PY312" -m venv "$VENV"
  "$PY" -m pip install --quiet --upgrade pip
fi
"$PY" --version
echo ""

# --- 2. the stack -----------------------------------------------------
echo "--- installing the audio stack ---"
"$VENV/bin/pip" install --quiet numpy scipy soundfile librosa
"$VENV/bin/pip" install --quiet pyloudnorm
"$VENV/bin/pip" install --quiet essentia
# pypdf is used by scripts/dj/pdf_text.py to read the build brief.
"$VENV/bin/pip" install --quiet pypdf

# madmom needs a C++ build, which needs Cython and setuptools in the venv,
# and the build isolation has to be off so it can see them.
"$VENV/bin/pip" install --quiet cython "setuptools" wheel
if ! "$PY" -c "import madmom" >/dev/null 2>&1; then
  "$VENV/bin/pip" install --quiet --no-build-isolation madmom || {
    echo ""
    echo "madmom failed to build. The build needs Cython and setuptools in"
    echo "the venv, and --no-build-isolation so it can see them:"
    echo "  $VENV/bin/pip install cython setuptools wheel"
    echo "  $VENV/bin/pip install --no-build-isolation madmom"
    exit 1
  }
fi
echo "  installed."
echo ""

# --- 3. the patches ---------------------------------------------------
echo "--- patching madmom for modern Python ---"
"$PY" scripts/dj/patch_madmom.py
echo ""

# --- 4. prove it ------------------------------------------------------
echo "--- proving the stack runs ---"
"$PY" scripts/dj/verify_stack.py
