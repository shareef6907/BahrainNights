#!/usr/bin/env bash
#
# DOWNLOAD THE "BEAT THIS!" ANNOTATIONS.
#
# Zenodo record 13922116 - "Beat This! Spectrograms for Beat and
# Downbeat Tracking", CC BY 4.0.
#
# The annotations are one file per dataset, with the beat and downbeat
# positions for every track. This is the file that decides whether the
# gate can be measured at all, and it is only 7 MB.
#
# The AUDIO for the datasets is large - candombe alone is 2.07 GB - so
# the audio is fetched only for the datasets that turn out to carry
# usable downbeat truth.

set -uo pipefail

DEST="${DJ_DATASET_DIR:-$HOME/dj-datasets}"
mkdir -p "$DEST"

echo "=== THE BEAT THIS! ANNOTATIONS ==="
OUT="$DEST/beat_this_annotations.zip"
WANT="a11e22e5f9aec7b14d8dd92b6251117c"

if [ -f "$OUT" ]; then
  echo "  already downloaded"
else
  echo "  downloading (7.2 MB) ..."
  if curl -sSL --retry 3 --max-time 600 \
      -o "$OUT.part" \
      "https://zenodo.org/api/records/13922116/files/beat_this_annotations.zip/content"; then
    mv "$OUT.part" "$OUT"
  else
    echo "  DOWNLOAD FAILED"
    rm -f "$OUT.part"
    exit 1
  fi
fi

GOT="$(md5 -q "$OUT")"
echo "  the size   : $(stat -f%z "$OUT") bytes"
echo "  the md5    : $GOT"
if [ "$GOT" = "$WANT" ]; then
  echo "  the verify : MATCHES the checksum Zenodo publishes"
else
  echo "  the verify : MISMATCH - expected $WANT"
  exit 1
fi

echo ""
echo "=== WHAT IS IN IT ==="
unzip -l "$OUT" 2>/dev/null | head -40
echo ""
echo "=== EXTRACTING ==="
unzip -q -o "$OUT" -d "$DEST/beat_this_annotations"
find "$DEST/beat_this_annotations" -type f | head -30
echo ""
echo "  the directories:"
find "$DEST/beat_this_annotations" -type d | head -20
