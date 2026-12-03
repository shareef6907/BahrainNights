#!/usr/bin/env bash
#
# FINISH THE BEAT THIS! DOWNLOADS AND VERIFY EVERY ONE.
#
# The gtzan archive finished downloading but the kill left it as a
# .part file, so it was never renamed or verified. The other two were
# interrupted mid-download.
#
# Each archive is verified against the checksum ZENODO PUBLISHES, not
# against a local copy, so the verification is against the source.
#
# Usage: bash scripts/dj/finish_beat_this_downloads.sh

set -uo pipefail

DEST="${DJ_DATASET_DIR:-$HOME/dj-datasets}"
BASE="https://zenodo.org/api/records/13922116/files"
cd "$DEST" || exit 1

# name : expected md5 : expected bytes
PLAN=(
  "gtzan:39a7dfe6a6b0a5279a94d770506db879:306944985"
  "candombe:6c30e2114f358e543a7decf955b28c0c:2072957923"
  "ballroom:8c2bc5363dd505d9122cbc65af0a58a1:4780542478"
)

for entry in "${PLAN[@]}"; do
  name="${entry%%:*}"
  rest="${entry#*:}"
  want="${rest%%:*}"
  size_want="${rest#*:}"
  final="beat_this_${name}.zip"
  part="${final}.part"

  echo "=== $name ==="

  # A completed .part whose checksum already matches is just renamed.
  if [ -f "$part" ]; then
    got="$(md5 -q "$part")"
    if [ "$got" = "$want" ]; then
      echo "  the download is already complete and verifies"
      mv "$part" "$final"
      got="$(md5 -q "$final")"
      echo "  the size   : $(stat -f%z "$final") bytes"
      echo "  the md5    : $got"
      echo "  the verify : MATCHES"
      echo "  beat_this_${name}.zip  $(stat -f%z "$final")  $got" >> "$DEST/beat_this_CHECKSUMS.txt"
      echo ""
      continue
    fi
    echo "  the partial download does not verify; resuming is not"
    echo "  possible, so it is restarted"
    rm -f "$part"
  fi

  if [ -f "$final" ]; then
    got="$(md5 -q "$final")"
    if [ "$got" = "$want" ]; then
      echo "  already downloaded and verified"
      echo "  beat_this_${name}.zip  $(stat -f%z "$final")  $got" >> "$DEST/beat_this_CHECKSUMS.txt"
      echo ""
      continue
    fi
    rm -f "$final"
  fi

  echo "  downloading ($((size_want / 1048576)) MB) ..."
  if curl -sSL --retry 3 --max-time 7200 -o "$part" \
      "$BASE/${name}.zip/content"; then
    got="$(md5 -q "$part")"
    size="$(stat -f%z "$part")"
    if [ "$got" = "$want" ] && [ "$size" = "$size_want" ]; then
      mv "$part" "$final"
      echo "  the size   : $size bytes"
      echo "  the md5    : $got"
      echo "  the verify : MATCHES the checksum Zenodo publishes"
      echo "  beat_this_${name}.zip  $size  $got" >> "$DEST/beat_this_CHECKSUMS.txt"
    else
      echo "  the verify : FAILED - md5 $got, size $size"
      rm -f "$part"
    fi
  else
    echo "  DOWNLOAD FAILED"
    rm -f "$part"
  fi
  echo ""
done

echo "=== THE CHECKSUMS ==="
sort -u "$DEST/beat_this_CHECKSUMS.txt" 2>/dev/null
