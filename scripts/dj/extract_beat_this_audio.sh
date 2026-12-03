#!/usr/bin/env bash
#
# EXTRACT THE BEAT THIS! AUDIO ARCHIVES.
#
# Each archive is verified against the checksum ZENODO PUBLISHES
# before it is unpacked, so a truncated download cannot be mistaken
# for good data.
#
# Usage: bash scripts/dj/extract_beat_this_audio.sh [gtzan|ballroom|candombe|all]

set -uo pipefail

DEST="${DJ_DATASET_DIR:-$HOME/dj-datasets}"
cd "$DEST" || exit 1

# name : expected md5
PLAN=(
  "gtzan:39a7dfe6a6b0a5279a94d770506db879"
  "candombe:6c30e2114f358e543a7decf955b28c0c"
  "ballroom:8c2bc5363dd505d9122cbc65af0a58a1"
)

WHICH="${1:-all}"

for entry in "${PLAN[@]}"; do
  name="${entry%%:*}"
  want="${entry#*:}"
  archive="beat_this_${name}.zip"

  if [ "$WHICH" != "all" ] && [ "$WHICH" != "$name" ]; then
    continue
  fi

  echo "=== $name ==="
  if [ ! -f "$archive" ]; then
    echo "  the archive is not here"
    echo ""
    continue
  fi

  got="$(md5 -q "$archive")"
  if [ "$got" != "$want" ]; then
    echo "  the checksum does NOT match - refusing to unpack"
    echo "    the expected : $want"
    echo "    the actual   : $got"
    echo ""
    continue
  fi
  echo "  the checksum matches Zenodo's"
  echo "  the size      : $(stat -f%z "$archive") bytes"

  outdir="beat_this_${name}"
  if [ -d "$outdir" ] && [ -n "$(ls -A "$outdir" 2>/dev/null)" ]; then
    echo "  already extracted"
    echo ""
    continue
  fi

  echo "  extracting ..."
  unzip -q -o "$archive" -d "$outdir" || {
    echo "  THE EXTRACTION FAILED"
    echo ""
    continue
  }
  echo "  the audio files: $(find "$outdir" -type f \( -iname '*.wav' -o -iname '*.mp3' -o -iname '*.flac' \) | wc -l | tr -d ' ')"
  find "$outdir" -maxdepth 2 -type d | head -6 | sed 's/^/    /'
  echo ""
done

echo "=== WHAT IS READY ==="
for name in gtzan candombe ballroom; do
  dir="beat_this_${name}"
  if [ -d "$dir" ]; then
    count="$(find "$dir" -type f \( -iname '*.wav' -o -iname '*.mp3' -o -iname '*.flac' \) | wc -l | tr -d ' ')"
    printf "  %-12s %6s audio files\n" "$name" "$count"
  else
    printf "  %-12s not extracted\n" "$name"
  fi
done
