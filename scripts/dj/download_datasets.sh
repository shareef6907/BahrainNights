#!/usr/bin/env bash
#
# DOWNLOAD THE ANNOTATIONS AND THE AUDIO, AND CHECK THE CHECKSUMS.
#
# Everything here is a PUBLIC download from Zenodo. No account is
# created and no login is needed.
#
# The MD5 sums are the ones Zenodo publishes for each file, so the
# verification is against the RECORD, not against my own download.
#
# Usage: bash scripts/dj/download_datasets.sh [annotations|audio|all]

set -uo pipefail

DEST="${DJ_DATASET_DIR:-$HOME/dj-datasets}"
mkdir -p "$DEST"

WHICH="${1:-all}"

download() {
  # $1 = url, $2 = filename, $3 = expected md5
  local url="$1" name="$2" want="$3"
  local out="$DEST/$name"

  if [ -f "$out" ]; then
    echo "  $name is already here ($(du -h "$out" | cut -f1))"
  else
    echo "  downloading $name ..."
    if ! curl -sSL --retry 3 --retry-delay 5 -o "$out.part" "$url"; then
      echo "  DOWNLOAD FAILED: $name"
      rm -f "$out.part"
      return 1
    fi
    mv "$out.part" "$out"
  fi

  local got
  got="$(md5 -q "$out")"
  local size
  size="$(stat -f%z "$out")"
  echo "  $name"
  echo "    size   : $size bytes"
  echo "    md5    : $got"
  if [ "$got" = "$want" ]; then
    echo "    verify : MATCHES the checksum Zenodo publishes"
  else
    echo "    verify : MISMATCH - expected $want"
    return 1
  fi
  echo "  $name  $size  $got" >> "$DEST/CHECKSUMS.txt"
  return 0
}

if [ "$WHICH" = "annotations" ] || [ "$WHICH" = "all" ]; then
  echo "=== THE ANNOTATIONS AND METADATA ==="
  download "https://zenodo.org/api/records/1095691/files/GiantSteps%2B.xlsx/content" \
    "giantsteps_plus.xlsx" "79ac74fe9d192514da1ffd686226c77b"
  download "https://zenodo.org/api/records/1095691/files/keys.zip/content" \
    "giantsteps_plus_keys.zip" "775b7d17e009f5818544cf505b6a96fd"
  download "https://zenodo.org/api/records/1095691/files/original_metadata.zip/content" \
    "giantsteps_plus_metadata.zip" "54181e0f34c35d9720439750d0b08091"
  download "https://zenodo.org/api/records/1101082/files/keys.zip/content" \
    "beatport_edm_keys.zip" "939abc05f36121badfac4087241ac172"
  download "https://zenodo.org/api/records/1101082/files/original_metadata.zip/content" \
    "beatport_edm_metadata.zip" "bb3e3ac1fe5dee7600ef2814accdf8f8"
  download "https://zenodo.org/api/records/1101082/files/Beatport-EDM-Key-Dataset.xlsx/content" \
    "beatport_edm_key_dataset.xlsx" "fbd16ee3ff89b07db48267b8fe61554c"
  echo ""
fi

if [ "$WHICH" = "audio" ] || [ "$WHICH" = "all" ]; then
  echo "=== THE AUDIO ==="
  download "https://zenodo.org/api/records/1095691/files/audio.zip/content" \
    "giantsteps_plus_audio.zip" "8ec9ade888d5a88ce435d7fda031929b"
  echo ""
  echo "=== THE MIREX DOWBEAT EXAMPLES ==="
  # The MIREX 2013 downbeat training data.
  download "https://www.music-ir.de/mirex/files/mirex2013-downbeats-training-data.zip" \
    "mirex_downbeats.zip" ""
  echo ""
fi

echo "=== THE CHECKSUMS ==="
cat "$DEST/CHECKSUMS.txt" 2>/dev/null
