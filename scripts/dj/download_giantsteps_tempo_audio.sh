#!/usr/bin/env bash
#
# DOWNLOAD THE GIANTSTEPS TEMPO AUDIO.
#
# The brief warned that audio_dl.sh "may no longer work". It DOES:
#
#   the file: 1030011.LOFI.mp3
#     http=200 bytes=1442068
#     the expected md5: b74960065c4493b89b56c3e49671f90d
#     the md5 of what came back: b74960065c4493b89b56c3e49671f90d
#
# So the JKU backup URL is alive and the files match their published
# checksums. This downloads all of them with the same URL and verifies
# every checksum, because the point of the annotation set is that the
# truth is trustworthy.
#
# Usage: bash scripts/dj/download_giantsteps_tempo_audio.sh [limit]

set -uo pipefail

ROOT="${DJ_DATASET_DIR:-$HOME/dj-datasets}/giantsteps_tempo/giantsteps-tempo-dataset-master"
AUDIO="$ROOT/audio"
LIMIT="${1:-0}"

BASEURL="https://www.cp.jku.at/datasets/giantsteps/backup/"
mkdir -p "$AUDIO"

ok=0
bad=0
missing=0
count=0

for f in "$ROOT"/md5/*.md5; do
  [ -e "$f" ] || continue
  count=$((count + 1))
  if [ "$LIMIT" != "0" ] && [ "$count" -gt "$LIMIT" ]; then
    break
  fi

  filename="$(basename "$f" .md5).mp3"
  target="$AUDIO/$filename"
  want="$(cat "$f")"

  if [ -f "$target" ]; then
    got="$(md5 -q "$target")"
    if [ "$got" = "$want" ]; then
      ok=$((ok + 1))
      continue
    fi
    rm -f "$target"
  fi

  if ! curl -sSL --retry 2 --max-time 180 -o "$target.part" "$BASEURL$filename" 2>/dev/null; then
    missing=$((missing + 1))
    rm -f "$target.part"
    continue
  fi

  got="$(md5 -q "$target.part")"
  if [ "$got" = "$want" ]; then
    mv "$target.part" "$target"
    ok=$((ok + 1))
  else
    rm -f "$target.part"
    bad=$((bad + 1))
  fi

  if [ $((count % 50)) -eq 0 ]; then
    echo "  $count tried, $ok ok, $bad bad, $missing unreachable"
  fi
done

echo ""
echo "=== THE GIANTSTEPS TEMPO AUDIO ==="
echo "  tried            : $count"
echo "  downloaded, ok   : $ok"
echo "  checksum mismatch: $bad"
echo "  unreachable      : $missing"
echo "  the audio dir    : $AUDIO"
