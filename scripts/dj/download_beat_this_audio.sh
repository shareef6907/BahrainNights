#!/usr/bin/env bash
#
# DOWNLOAD THE BEAT THIS! AUDIO.
#
# Zenodo record 13922116, CC BY 4.0. Every archive's checksum is the
# one Zenodo publishes, and every file is verified against it.
#
# The order is by what the GATE needs, not by size:
#
#   gtzan      999 tracks, 293 MB  - the cheapest per track by a
#                                    factor of 15, and it has downbeats
#   ballroom   685 tracks, 4.6 GB  - ballroom DANCE music with beat
#                                    AND downbeat annotations
#   candombe    35 tracks, 2.0 GB  - live polyrhythmic percussion, the
#                                    closest free proxy to the afro
#                                    house problem
#
# Usage: bash scripts/dj/download_beat_this_audio.sh [gtzan|ballroom|candombe|all]

set -uo pipefail

DEST="${DJ_DATASET_DIR:-$HOME/dj-datasets}"
BASE="https://zenodo.org/api/records/13922116/files"
mkdir -p "$DEST"

WHICH="${1:-all}"

fetch() {
  # $1 = the archive name, $2 = the expected md5
  local name="$1" want="$2"
  local out="$DEST/beat_this_${name}.zip"

  if [ -f "$out" ]; then
    echo "  $name is already here"
  else
    echo "  downloading $name ..."
    if ! curl -sSL --retry 3 --max-time 7200 -o "$out.part" \
        "$BASE/${name}.zip/content"; then
      echo "  DOWNLOAD FAILED: $name"
      rm -f "$out.part"
      return 1
    fi
    mv "$out.part" "$out"
  fi

  local got size
  got="$(md5 -q "$out")"
  size="$(stat -f%z "$out")"
  echo "  $name"
  echo "    the size   : $size bytes"
  echo "    the md5    : $got"
  if [ "$got" = "$want" ]; then
    echo "    the verify : MATCHES the checksum Zenodo publishes"
  else
    echo "    the verify : MISMATCH - expected $want"
    return 1
  fi
  echo "  beat_this_${name}.zip  $size  $got" >> "$DEST/beat_this_CHECKSUMS.txt"
  return 0
}

if [ "$WHICH" = "gtzan" ] || [ "$WHICH" = "all" ]; then
  echo "=== GTZAN ==="
  fetch "gtzan" "39a7dfe6a6b0a5279a94d770506db879"
  echo ""
fi

if [ "$WHICH" = "ballroom" ] || [ "$WHICH" = "all" ]; then
  echo "=== BALLROOM ==="
  fetch "ballroom" "8c2bc5363dd505d9122cbc65af0a58a1"
  echo ""
fi

if [ "$WHICH" = "candombe" ] || [ "$WHICH" = "all" ]; then
  echo "=== CANDOMBE ==="
  fetch "candombe" "6c30e2114f358e543a7decf955b28c0c"
  echo ""
fi

echo "=== WHAT WE GOT ==="
cat "$DEST/beat_this_CHECKSUMS.txt" 2>/dev/null
