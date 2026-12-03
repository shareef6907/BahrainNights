#!/usr/bin/env bash
#
# THE OTHER DATASETS.
#
# The MIREX downbeat training data was hosted at music-ir.de, which no
# longer resolves. MIREX data has moved to the MIREX website itself
# and to archive.org. This tries the known locations and reports what
# worked.
#
# Also: the GiantSteps tempo dataset, whose audio comes from a
# download script. The brief says to test whether that script still
# works, and to STOP on that dataset if it does not.
#
# Usage: bash scripts/dj/download_other_datasets.sh

set -uo pipefail

DEST="${DJ_DATASET_DIR:-$HOME/dj-datasets}"
mkdir -p "$DEST"

try() {
  # $1 = label, $2 = url
  echo "  trying $1"
  echo "    $2"
  local out="$DEST/$1"
  if curl -sSL --retry 2 --max-time 900 -o "$out.part" "$2" 2>/tmp/dj_curl_err.txt; then
    local size
    size="$(stat -f%z "$out.part" 2>/dev/null || echo 0)"
    if [ "$size" -gt 100000 ]; then
      mv "$out.part" "$out"
      echo "    OK - $size bytes"
      return 0
    fi
    echo "    too small ($size bytes), discarded"
    rm -f "$out.part"
  fi
  echo "    failed: $(head -c 200 /tmp/dj_curl_err.txt | tr '\n' ' ')"
  rm -f "$out.part"
  return 1
}

echo "=== THE MIREX DOWBEAT TRAINING DATA ==="
try "mirex_downbeats_2013.zip" \
  "https://www.music-ir.de/mirex/files/mirex2013-downbeats-training-data.zip"
try "mirex_downbeats_2014.zip" \
  "https://www.music-ir.de/mirex/files/mirex2014-downbeats-training-data.zip"
try "mirex_downbeats_2013_mirror.zip" \
  "https://zenodo.org/records/1290726/files/mirex2013-downbeats-training-data.zip"

echo ""
echo "=== THE GIANTSTEPS TEMPO DATASET ANNOTATIONS ==="
# The annotations are in the repository. The AUDIO is not - it comes
# from audio_dl.sh, which the brief says may no longer work.
try "giantsteps_tempo.zip" \
  "https://github.com/GiantSteps/giantsteps-tempo-dataset/archive/refs/heads/master.zip"

echo ""
echo "=== THE CANDOMBE DATASET ==="
try "candombe.zip" \
  "https://github.com/urinieto/candombe/archive/refs/heads/master.zip"

echo ""
echo "=== WHAT WE GOT ==="
ls -la "$DEST"/*.zip 2>/dev/null | awk '{print $5, $NF}'
