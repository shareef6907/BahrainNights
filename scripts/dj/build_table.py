#!/usr/bin/env python3
"""
BUILD THE NORMALISED TRACK TABLE FROM EVERY DATASET.

Each dataset is read on its own terms, and the result is ONE table
with ONE schema.

WHAT EACH DATASET ACTUALLY GIVES
---------------------------------
  GiantSteps+ EDM Key    600 two-minute Beatport excerpts, with BPM,
                          key and genre. NO downbeat truth.
  Beatport EDM Key       1,486 two-minute excerpts with key labels,
                          comments and confidence. NO downbeat truth.
  GiantSteps Tempo       664 two-minute excerpts with a BPM annotation
                          and a genre. NO downbeat truth.
  Candombe               2 recordings of live percussion, with beat
                          positions AND the beat's position in the bar,
                          so the downbeats are recoverable.

So the downbeat criterion has exactly TWO tracks of ground truth
unless MIREX turns up. That is the honest shape of the data, and the
table records it rather than hiding it.

THE BEATPORT EXCERPTS
----------------------
The audio is a two-minute preview cut from mid-track. The metadata
records the preview's offset in the full track, and that offset is
kept in the track's extra fields, because the preview's first downbeat
is a mid-track bar line and not the song's first downbeat.

Usage: python3 scripts/dj/build_table.py [output path]
"""
import csv
import json
import math
import os
import re
import sys
import zipfile
from typing import Any, Dict, List, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from engine.table import (  # noqa: E402
    CATEGORY_FOUR_ON_THE_FLOOR,
    CATEGORY_HALF_DOUBLE_TIME,
    CATEGORY_UNKNOWN,
    Track,
    normalise_tempo,
    summarise,
    write_table,
)

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))

#: The genre to category mapping.
#
#: The brief's categories are about what BREAKS A DETECTOR, and the
#: datasets give genre rather than those categories. The mapping below
#: is explicit and stated, because a silent mapping would make the
#: per-category table meaningless.
GENRE_CATEGORY = {
    'Tech House': CATEGORY_FOUR_ON_THE_FLOOR,
    'House': CATEGORY_FOUR_ON_THE_FLOOR,
    'Deep House': CATEGORY_FOUR_ON_THE_FLOOR,
    'Progressive House': CATEGORY_FOUR_ON_THE_FLOOR,
    'Electro House': CATEGORY_FOUR_ON_THE_FLOOR,
    'Electro & Minimal': CATEGORY_FOUR_ON_THE_FLOOR,
    'Dance': CATEGORY_FOUR_ON_THE_FLOOR,
    'Disco': CATEGORY_FOUR_ON_THE_FLOOR,
    'Pop': CATEGORY_FOUR_ON_THE_FLOOR,
    'Trance': CATEGORY_FOUR_ON_THE_FLOOR,
    'Big Room': CATEGORY_HALF_DOUBLE_TIME,
    'Drum & Bass': CATEGORY_HALF_DOUBLE_TIME,
    'Dubstep': CATEGORY_HALF_DOUBLE_TIME,
    'Electro': CATEGORY_HALF_DOUBLE_TIME,
    'Techno': CATEGORY_FOUR_ON_THE_FLOOR,
    'Minimal': CATEGORY_FOUR_ON_THE_FLOOR,
}


def category_for(genres: List[str]) -> str:
    for genre in genres or []:
        if genre in GENRE_CATEGORY:
            return GENRE_CATEGORY[genre]
    return CATEGORY_UNKNOWN


def parse_duration(mono_info: Any) -> Optional[float]:
    """The duration of a decoded audio file."""
    if mono_info is None:
        return None
    try:
        import soundfile as sf
        info = sf.info(mono_info)
        return float(info.duration)
    except Exception:
        return None


def sample_rate_of(path: str) -> Optional[int]:
    try:
        import soundfile as sf
        return int(sf.info(path).samplerate)
    except Exception:
        return None


def build_giantsteps_plus() -> List[Track]:
    """The GiantSteps+ EDM Key set: 600 excerpts with bpm, key, genre."""
    metadata_zip = os.path.join(DEST, 'giantsteps_plus_metadata.zip')
    keys_zip = os.path.join(DEST, 'giantsteps_plus_keys.zip')
    audio_dir = os.path.join(DEST, 'giantsteps_audio', 'audio')
    if not os.path.exists(metadata_zip):
        print('  the GiantSteps+ metadata is not here')
        return []

    # The key annotations, by track id.
    keys: Dict[str, str] = {}
    if os.path.exists(keys_zip):
        with zipfile.ZipFile(keys_zip) as archive:
            for entry in archive.namelist():
                if entry.startswith('__MACOSX') or entry.endswith('/'):
                    continue
                if not entry.endswith('.txt'):
                    continue
                # The filename is "<id> <artist> - <title>.txt".
                track_id = entry.rsplit('/', 1)[-1].split(' ', 1)[0]
                with archive.open(entry) as handle:
                    text = handle.read().decode('utf-8', 'replace').strip()
                if text:
                    keys[track_id] = text

    tracks: List[Track] = []
    with zipfile.ZipFile(metadata_zip) as archive:
        entries = [
            e for e in archive.namelist()
            if e.endswith('.json') and not e.startswith('__MACOSX')
        ]
        for entry in entries:
            with archive.open(entry) as handle:
                try:
                    data = json.loads(handle.read().decode('utf-8', 'replace'))
                except Exception:
                    continue
            track_id = str(data.get('id') or '')
            if not track_id:
                continue

            # The audio file, matched on the id prefix.
            audio_path = None
            if os.path.isdir(audio_dir):
                for name in os.listdir(audio_dir):
                    if name.startswith(track_id + ' '):
                        audio_path = os.path.join(audio_dir, name)
                        break
            if audio_path is None:
                continue

            bpm = data.get('bpm')
            try:
                bpm = float(bpm) if bpm not in (None, '') else None
            except (TypeError, ValueError):
                bpm = None
            # A BPM of zero is Beatport saying "unknown", not a tempo.
            if bpm is not None and bpm <= 0:
                bpm = None

            genres = [g.get('name') for g in (data.get('genres') or [])]
            preview_offset = (
                (data.get('preview') or {}).get('mp3') or {}
            ).get('offset') or {}

            artists = ', '.join(
                a.get('name', '') for a in (data.get('artists') or [])
            )

            tracks.append(
                Track(
                    track_id='giantsteps_plus/%s' % track_id,
                    source_dataset='giantsteps_plus_edm_key',
                    path=audio_path,
                    duration_s=parse_duration(audio_path),
                    sample_rate=sample_rate_of(audio_path),
                    truth_bpm=bpm,
                    truth_key=keys.get(track_id),
                    # NO DOWNBEAT TRUTH IN THIS DATASET.
                    truth_downbeat_s=None,
                    truth_beats=None,
                    category=category_for(genres),
                    extra={
                        'artist': artists,
                        'title': data.get('title'),
                        'genres': genres,
                        'beatport_preview_offset_start_ms':
                            preview_offset.get('start'),
                        'beatport_preview_offset_end_ms':
                            preview_offset.get('end'),
                        'is_two_minute_preview': True,
                    },
                )
            )
    return tracks


def build_beatport_edm() -> List[Track]:
    """The Beatport EDM Key set: 1,486 excerpts with key and confidence."""
    metadata_zip = os.path.join(DEST, 'beatport_edm_metadata.zip')
    keys_zip = os.path.join(DEST, 'beatport_edm_keys.zip')
    audio_dir = os.path.join(DEST, 'beatport_edm_audio', 'audio')
    if not os.path.exists(metadata_zip):
        print('  the Beatport EDM metadata is not here')
        return []

    keys: Dict[str, str] = {}
    if os.path.exists(keys_zip):
        with zipfile.ZipFile(keys_zip) as archive:
            for entry in archive.namelist():
                if entry.startswith('__MACOSX') or entry.endswith('/'):
                    continue
                if not entry.endswith('.txt'):
                    continue
                track_id = entry.rsplit('/', 1)[-1].split(' ', 1)[0]
                with archive.open(entry) as handle:
                    text = handle.read().decode('utf-8', 'replace').strip()
                if text:
                    keys[track_id] = text

    tracks: List[Track] = []
    with zipfile.ZipFile(metadata_zip) as archive:
        entries = [
            e for e in archive.namelist()
            if e.endswith('.json') and not e.startswith('__MACOSX')
        ]
        for entry in entries:
            with archive.open(entry) as handle:
                try:
                    data = json.loads(handle.read().decode('utf-8', 'replace'))
                except Exception:
                    continue
            track_id = str(data.get('id') or '')
            if not track_id:
                continue

            audio_path = None
            if os.path.isdir(audio_dir):
                for name in os.listdir(audio_dir):
                    if name.startswith(track_id + ' '):
                        audio_path = os.path.join(audio_dir, name)
                        break
            if audio_path is None:
                continue

            bpm = data.get('bpm')
            try:
                bpm = float(bpm) if bpm not in (None, '') else None
            except (TypeError, ValueError):
                bpm = None
            if bpm is not None and bpm <= 0:
                bpm = None

            genres = [g.get('name') for g in (data.get('genres') or [])]
            preview_offset = (
                (data.get('preview') or {}).get('mp3') or {}
            ).get('offset') or {}

            tracks.append(
                Track(
                    track_id='beatport_edm/%s' % track_id,
                    source_dataset='beatport_edm_key',
                    path=audio_path,
                    duration_s=parse_duration(audio_path),
                    sample_rate=sample_rate_of(audio_path),
                    truth_bpm=bpm,
                    truth_key=keys.get(track_id),
                    truth_downbeat_s=None,
                    truth_beats=None,
                    category=category_for(genres),
                    extra={
                        'artist': ', '.join(
                            a.get('name', '') for a in (data.get('artists') or [])
                        ),
                        'title': data.get('title'),
                        'genres': genres,
                        'beatport_preview_offset_start_ms':
                            preview_offset.get('start'),
                        'beatport_preview_offset_end_ms':
                            preview_offset.get('end'),
                        'is_two_minute_preview': True,
                    },
                )
            )
    return tracks


def build_giantsteps_tempo() -> List[Track]:
    """The GiantSteps Tempo set: 664 excerpts with a BPM annotation."""
    root = os.path.join(DEST, 'giantsteps_tempo',
                        'giantsteps-tempo-dataset-master')
    audio_dir = os.path.join(root, 'audio')
    tempo_dir = os.path.join(root, 'annotations', 'tempo')
    genre_dir = os.path.join(root, 'annotations', 'genre')
    if not os.path.isdir(tempo_dir):
        print('  the GiantSteps Tempo annotations are not here')
        return []

    genres: Dict[str, str] = {}
    if os.path.isdir(genre_dir):
        for name in os.listdir(genre_dir):
            track_id = name.rsplit('.', 1)[0]
            with open(os.path.join(genre_dir, name), encoding='utf-8') as fh:
                genres[track_id] = fh.read().strip()

    tracks: List[Track] = []
    for name in sorted(os.listdir(tempo_dir)):
        if not name.endswith('.bpm'):
            continue
        base = name[:-4]
        with open(os.path.join(tempo_dir, name), encoding='utf-8') as fh:
            text = fh.read().strip()
        try:
            bpm = float(text)
        except ValueError:
            continue

        audio_path = os.path.join(audio_dir, '%s.mp3' % base)
        if not os.path.exists(audio_path):
            continue

        # THE TEMPO CONVENTION, HANDLED EXPLICITLY.
        #
        # The GiantSteps tempo set annotates the RAW tempo, with
        # values from 53 to 200, while the Beatport-derived sets
        # annotate in the 85-155 range. So the truth is normalised to
        # the range the detector reports in, and what was done is
        # recorded on the track.
        normalised_bpm, tempo_adjustment = normalise_tempo(
            bpm, 'giantsteps_tempo'
        )

        genre = genres.get(base, '')
        tracks.append(
            Track(
                track_id='giantsteps_tempo/%s' % base,
                source_dataset='giantsteps_tempo',
                path=audio_path,
                duration_s=parse_duration(audio_path),
                sample_rate=sample_rate_of(audio_path),
                truth_bpm=normalised_bpm,
                # NO KEY TRUTH IN THIS DATASET.
                truth_key=None,
                truth_downbeat_s=None,
                truth_beats=None,
                category=category_for([genre]),
                extra={
                    'genre': genre,
                    'is_two_minute_preview': True,
                    # The annotation as it was published, and what the
                    # normalisation did to it.
                    'truth_bpm_as_published': bpm,
                    'tempo_convention_adjustment': tempo_adjustment,
                },
            )
        )
    return tracks


def build_candombe() -> List[Track]:
    """The candombe set: live percussion with beat AND downbeat truth.

    The annotation format is `time_seconds,bar.beat`, so the `.1`
    entries ARE the downbeats. This is the only dataset in the set
    with downbeat ground truth.
    """
    base = os.path.join(DEST, 'carat_src', 'carat-master', 'examples',
                        'data', 'candombe')
    if not os.path.isdir(base):
        print('  the candombe data is not here')
        return []

    # The audio file for each annotation file.
    #
    # The stems do NOT always match: the annotation file is
    # "Take_211_chico_beats.csv" and the audio is "Take_211_chico.wav",
    # so the "_beats" suffix has to come off.
    wavs = {}
    for name in os.listdir(base):
        if name.endswith('.wav'):
            wavs[name[:-4]] = os.path.join(base, name)

    def match_audio(stem: str) -> Optional[str]:
        if stem in wavs:
            return wavs[stem]
        for suffix in ('_beats', '_downbeats', '_onsets'):
            if stem.endswith(suffix) and stem[:-len(suffix)] in wavs:
                return wavs[stem[:-len(suffix)]]
        return None

    tracks: List[Track] = []
    for name in sorted(os.listdir(base)):
        if not name.endswith('.csv') or name.endswith('_onsets.csv'):
            continue
        stem = name[:-4]
        audio_path = match_audio(stem)
        if audio_path is None:
            print('    no audio for the annotation file %s' % name)
            continue

        beats: List[float] = []
        downbeats: List[float] = []
        rows = []
        with open(os.path.join(base, name), newline='',
                  encoding='utf-8') as handle:
            for row in csv.reader(handle):
                if len(row) < 2:
                    continue
                try:
                    time_s = float(row[0])
                    label = float(row[1])
                except ValueError:
                    continue
                beats.append(time_s)
                rows.append((time_s, label))
                # THE LABEL IS bar.beat - "1.1" is bar 1 beat 1,
                # "1.2" is bar 1 beat 2, "12.3" is bar 12 beat 3.
                #
                # So the beat part is the FRACTION after the decimal
                # point, scaled by ten, and the beat being 1 is the
                # downbeat.
                #
                # The earlier version only looked at labels that were
                # whole numbers, which found none - every label here
                # has a fractional part.
                bar = math.floor(label)
                beat_in_bar = int(round((label - bar) * 10))
                if beat_in_bar == 1:
                    downbeats.append(time_s)

        if not downbeats:
            continue

        tracks.append(
            Track(
                track_id='candombe/%s' % stem,
                source_dataset='candombe',
                path=audio_path,
                duration_s=parse_duration(audio_path),
                sample_rate=sample_rate_of(audio_path),
                # The tempo, from the annotated beat intervals.
                truth_bpm=(
                    60.0 / (sum(
                        beats[i + 1] - beats[i] for i in range(len(beats) - 1)
                    ) / max(1, len(beats) - 1))
                    if len(beats) > 2 else None
                ),
                truth_key=None,
                truth_downbeat_s=downbeats[0],
                truth_beats=beats,
                # The closest free proxy to the afro house problem: dense
                # live polyrhythmic percussion.
                category='afro_live_percussion',
                extra={
                    'downbeat_count': len(downbeats),
                    'beat_count': len(beats),
                    'annotation_file': name,
                    'is_live_percussion': True,
                },
            )
        )
    return tracks


def main() -> None:
    output = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        DEST, 'track_table.json'
    )

    print('=== BUILDING THE NORMALISED TRACK TABLE ===')
    print('')

    all_tracks: List[Track] = []
    for name, builder in [
        ('GiantSteps+ EDM Key', build_giantsteps_plus),
        ('Beatport EDM Key', build_beatport_edm),
        ('GiantSteps Tempo', build_giantsteps_tempo),
        ('Candombe', build_candombe),
    ]:
        tracks = builder()
        print('  %-24s %4d tracks' % (name, len(tracks)))
        all_tracks.extend(tracks)

    print('')
    path = write_table(all_tracks, output)
    print('  wrote %s' % path)
    print('')
    print('=== THE TABLE ===')
    print('')
    print(summarise(all_tracks))
    print('')


if __name__ == '__main__':
    main()
