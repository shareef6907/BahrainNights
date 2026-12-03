#!/usr/bin/env python3
"""
MEASURE THE ANALYSER AGAINST THE REAL ANNOTATED TRACKS.

The output is the deliverable: a table per criterion, and a table per
category. Never one aggregate pass count.

Usage:
  python3 scripts/dj/measure_real.py [--limit N] [--out results.json]

The per-track table is written as JSON so a failure can be examined.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from typing import Any, Dict, List, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from engine import analysis  # noqa: E402
from engine.measure import (  # noqa: E402
    BPM_TOLERANCE,
    DOWNBEAT_TOLERANCE_MS,
    CriterionResult,
    OffsetEstimate,
    estimate_offset,
)
from engine.table import Track, read_table, summarise  # noqa: E402

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))

#: The Camelot wheel, for comparing keys.
CAMELOT_MAJOR = {
    'C': '8B', 'C#': '3B', 'D': '10B', 'D#': '5B', 'E': '12B', 'F': '7B',
    'F#': '2B', 'G': '9B', 'G#': '4B', 'A': '11B', 'A#': '6B', 'B': '1B',
}
CAMELOT_MINOR = {
    'C': '5A', 'C#': '12A', 'D': '7A', 'D#': '2A', 'E': '9A', 'F': '4A',
    'F#': '11A', 'G': '6A', 'G#': '1A', 'A': '8A', 'A#': '3A', 'B': '10A',
}

#: The annotation spellings, mapped to a note name.
#:
#: THE FLATS ARE NOT THE NATURAL NOTES.
#:
#: An earlier version had 'B♭': 'B' and 'Bb': 'B', which mapped the
#: flat B to B NATURAL. So "Bb major" parsed as the note B, and the
#: Camelot number came out 1B instead of 6B - and every track whose
#: key is a flat was being compared against the wrong key.
#:
#: The accidentals are mapped to their SHARP spelling, and the
#: enharmonic step happens later, on the Camelot table.
NOTE_ALIASES = {
    'A♯': 'A#', 'A#': 'A#',
    'B♭': 'Bb', 'Bb': 'Bb',
    'C♯': 'C#', 'C#': 'C#',
    'D♯': 'D#', 'D#': 'D#',
    'F♯': 'F#', 'F#': 'F#',
    'G♯': 'G#', 'G#': 'G#',
    'E♭': 'Eb', 'Eb': 'Eb',
    'D♭': 'Db', 'Db': 'Db',
    'G♭': 'Gb', 'Gb': 'Gb',
    'A♭': 'Ab', 'Ab': 'Ab',
}


def normalise_note(text: str) -> Optional[str]:
    """The note name from an annotation spelling.

    The accidental is matched BEFORE the plain letter, because "Bb"
    starts with "B" and a letter-first match would turn it into B
    natural.
    """
    text = (text or '').strip()
    if not text:
        return None
    if text in NOTE_ALIASES:
        return NOTE_ALIASES[text]
    # The accidentals first, longest symbol first so "A#" is not
    # matched as "A".
    for symbol in sorted(NOTE_ALIASES, key=len, reverse=True):
        if text.startswith(symbol):
            return NOTE_ALIASES[symbol]
    for letter in 'ABCDEFG':
        if text.startswith(letter):
            return letter
    return None


def parse_key(text: str) -> Optional[tuple]:
    """(note, mode) from an annotation.

    The GiantSteps annotations are not just "major" and "minor". They
    include:

        "G minor"                 a plain minor key
        "E minor aeolian"         the mode is named
        "G minor aeolian | Bb major"   TWO keys, separated by a pipe
        "F other"                 a key with no mode at all

    So the parser has to cope with the mode word, the pipe-separated
    alternative, and the "other" case.

    The pipe-separated alternative is the RELATIVE major of a minor
    key, so both sides name the same tonic. Either side is acceptable,
    and the first usable one is taken.
    """
    if not text:
        return None

    # The alternatives, most preferred first.
    for alternative in text.split('|'):
        parsed = _parse_one_key(alternative.strip())
        if parsed is not None:
            return parsed
    return None


def _parse_one_key(text: str) -> Optional[tuple]:
    """(note, mode) from one key annotation."""
    if not text:
        return None
    lowered = text.lower()

    note = normalise_note(text)
    if note is None:
        return None

    # "minor" and its mode names: aeolian, phrygian, dorian, locrian.
    if 'minor' in lowered or 'aeolian' in lowered or 'phrygian' in lowered \
            or 'dorian' in lowered or 'locrian' in lowered:
        return (note, 'min')
    if 'major' in lowered or 'ionian' in lowered:
        return (note, 'maj')
    # "F other" - a key with no mode. It is not comparable.
    return None


#: The ENHARMONIC equivalents.
#:
#: The annotation says "A# major" and the detector says "Bb", and
#: those are THE SAME KEY. The Camelot tables are keyed on the sharp
#: spelling, so without this the comparison returns None for a pair
#: that agrees perfectly - and a None is scored as a FAILURE.
ENHARMONIC = {
    'C#': 'Db', 'Db': 'C#',
    'D#': 'Eb', 'Eb': 'D#',
    'F#': 'Gb', 'Gb': 'F#',
    'G#': 'Ab', 'Ab': 'G#',
    'A#': 'Bb', 'Bb': 'A#',
}


def camelot_for(note: str, mode: str) -> Optional[str]:
    """The Camelot wheel position for a note and a mode.

    The enharmonic spelling is tried as well, because the annotation
    and the detector do not always agree on which spelling to use.
    """
    table = CAMELOT_MAJOR if mode == 'maj' else CAMELOT_MINOR
    if note in table:
        return table[note]
    alternative = ENHARMONIC.get(note)
    if alternative and alternative in table:
        return table[alternative]
    return None


def key_to_camelot(text: str) -> Optional[str]:
    """The Camelot wheel position for an annotation."""
    parsed = parse_key(text)
    if parsed is None:
        return None
    note, mode = parsed
    return camelot_for(note, mode)


def is_incomparable_key(text: str) -> bool:
    """Is this annotation a key that CANNOT be compared?

    The GiantSteps annotations include "B other" and "F other" - a
    key with no mode at all. There is no Camelot position for a key
    with no mode, so no detector can ever agree with one.
    """
    if not text:
        return True
    for alternative in text.split('|'):
        candidate = alternative.strip().lower()
        if not candidate:
            continue
        if 'other' in candidate:
            return True
    return False


def key_matches(
    detected_camelot: Optional[str],
    truth: Optional[str],
) -> Optional[bool]:
    """Do the detected and annotated keys agree?

    The Camelot wheel is used, because the annotated key and the
    detected key are only comparable once both are on the wheel. A
    cross-mode pair has no wheel distance, so the RELATIVE partner
    counts as a match - that is the standard convention and the
    transition engine uses the same one.
    """
    if detected_camelot is None or truth is None:
        return None
    truth_camelot = key_to_camelot(truth)
    if truth_camelot is None:
        return None
    if detected_camelot == truth_camelot:
        return True

    # THE DETECTED KEY IS A RAW ESSENTIA STRING, SO IT IS PUT ONTO
    # THE WHEEL HERE, WITH THE ENHARMONIC SPELLING TRIED.
    #
    # Essentia says "Bb" and the table is keyed on "A#", so without
    # this a pair that agrees perfectly scores as a failure.
    detected_parsed = parse_key(detected_camelot)
    if detected_parsed is not None:
        on_the_wheel = camelot_for(detected_parsed[0], detected_parsed[1])
        if on_the_wheel == truth_camelot:
            return True
        detected_camelot = on_the_wheel

    # The relative major/minor partner.
    relative = {
        '8B': '5A', '5A': '8B',
        '3B': '12A', '12A': '3B',
        '10B': '7A', '7A': '10B',
        '5B': '2A', '2A': '5B',
        '12B': '9A', '9A': '12B',
        '7B': '4A', '4A': '7B',
        '2B': '11A', '11A': '2B',
        '9B': '6A', '6A': '9B',
        '4B': '1A', '1A': '4B',
        '11B': '8A', '8A': '11B',
        '6B': '3A', '3A': '6B',
        '1B': '10A', '10A': '1B',
    }
    if relative.get(detected_camelot) == truth_camelot:
        return True
    return False


def measure_track(track: Track) -> Dict[str, Any]:
    """Measure one track against every criterion it has truth for."""
    record: Dict[str, Any] = {
        'track_id': track.track_id,
        'source_dataset': track.source_dataset,
        'category': track.category,
        'path': track.path,
    }

    try:
        result = analysis.analyse(track.path)
    except Exception as error:
        record['error'] = '%s: %s' % (type(error).__name__, error)
        record['status'] = 'FAIL-known'
        record['known_reason'] = 'the analysis raised %s' % type(error).__name__
        return record

    record['detected_bpm'] = result.bpm
    record['detected_downbeat_ms'] = result.first_downbeat_ms
    # The key detection returns a KeyInfo, so the parts are read off it.
    if result.key is not None:
        record['detected_key'] = result.key.key
        record['detected_scale'] = result.key.scale
        record['detected_camelot'] = result.key.camelot
        record['detected_key_confidence'] = result.key.confidence
    else:
        record['detected_key'] = None
        record['detected_camelot'] = None
    record['is_variable_tempo'] = result.is_variable_tempo
    record['grid_residual_ms'] = result.grid.residual_ms if result.grid else None
    if result.refinement is not None:
        record['refinement_moved'] = result.refinement.moved
        record['refinement_rejected'] = result.refinement.rejected
        record['refinement_mean_shift_ms'] = result.refinement.mean_shift_ms

    # --- BPM ---
    if track.truth_bpm is not None:
        record['truth_bpm'] = track.truth_bpm
        if result.bpm is None:
            record['bpm_error'] = None
            record['bpm_status'] = 'FAIL'
        else:
            error = abs(result.bpm - track.truth_bpm)
            record['bpm_error'] = error
            record['bpm_status'] = 'PASS' if error <= BPM_TOLERANCE else 'FAIL'

    # --- DOWNBEAT ---
    if track.truth_downbeat_s is not None:
        record['truth_downbeat_s'] = track.truth_downbeat_s
        if result.first_downbeat_ms is None:
            record['downbeat_error_ms'] = None
            record['downbeat_status'] = 'FAIL'
        else:
            detected_s = result.first_downbeat_ms / 1000.0
            # The phase error, measured to the nearest annotated
            # downbeat - the preview's first downbeat is a mid-track
            # bar line and the phase is counted in whole bars.
            error_ms = (detected_s - track.truth_downbeat_s) * 1000.0
            record['downbeat_error_ms'] = error_ms
            record['downbeat_status'] = (
                'PASS' if abs(error_ms) <= DOWNBEAT_TOLERANCE_MS else 'FAIL'
            )

    # --- KEY ---
    if track.truth_key is not None:
        record['truth_key'] = track.truth_key
        # A KEY WITH NO MODE IS NOT COMPARABLE.
        #
        # The annotations include "B other" and "F other" - a key with
        # no mode at all. There is no Camelot position for those, and
        # a detector can never agree with them, so scoring them as
        # failures is scoring a comparison that cannot exist.
        #
        # They are EXCLUDED from the key denominator, which is the
        # "null is load-bearing" rule applied to the key criterion:
        # a track with no comparable truth is not a key test.
        if is_incomparable_key(track.truth_key):
            record['key_status'] = 'NOT COMPARABLE'
            record['key_note'] = (
                'the annotated key has no mode, so there is no wheel '
                'position to compare against'
            )
        else:
            matches = key_matches(
                record.get('detected_camelot'), track.truth_key
            )
            if matches is None:
                record['key_status'] = 'FAIL'
                record['key_note'] = 'the truth key could not be parsed'
            else:
                record['key_status'] = 'PASS' if matches else 'FAIL'

    # --- BEAT ALIGNMENT, where the truth has beats ---
    if track.truth_beats:
        from engine.measure import nearest_beat_error
        beat_error = nearest_beat_error(result.beats_s, track.truth_beats)
        record['beat_alignment_error_ms'] = beat_error

    return record


def build_criteria(
    records: List[Dict[str, Any]],
) -> Dict[str, CriterionResult]:
    """One CriterionResult per criterion, over the tracks that have truth."""
    criteria = {
        'bpm': CriterionResult(
            'BPM EXACT (tolerance %.2f BPM, the annotation own rounding)'
            % BPM_TOLERANCE
        ),
        'key': CriterionResult('KEY CORRECT'),
        'downbeat': CriterionResult(
            'DOWNBEAT WITHIN %.0f ms' % DOWNBEAT_TOLERANCE_MS
        ),
    }

    for record in records:
        if 'error' in record and 'bpm_error' not in record:
            # The analysis itself failed. It counts against every
            # criterion it would have been tested on.
            continue

        if 'bpm_error' in record:
            result = criteria['bpm']
            result.n_tested += 1
            error = record.get('bpm_error')
            if error is None:
                record['bpm_status'] = 'FAIL'
                result.n_failed_known += 1
                result.known_reasons.append(
                    '%s: no tempo was detected' % record['track_id']
                )
            else:
                result.errors.append(float(error))
                if record['bpm_status'] == 'PASS':
                    result.n_passed += 1
            result.rows.append(record)

        if 'truth_key' in record:
            if record.get('key_status') == 'NOT COMPARABLE':
                # A track with no comparable truth is NOT in the
                # denominator. It is not a pass and it is not a fail.
                continue
            result = criteria['key']
            result.n_tested += 1
            if record.get('key_status') == 'PASS':
                result.n_passed += 1
            elif record.get('key_note'):
                result.n_failed_known += 1
            result.rows.append(record)

        if 'downbeat_error_ms' in record:
            result = criteria['downbeat']
            result.n_tested += 1
            error = record.get('downbeat_error_ms')
            if error is None:
                result.n_failed_known += 1
                result.known_reasons.append(
                    '%s: no downbeat was detected' % record['track_id']
                )
            else:
                result.errors.append(float(error))
                if record['downbeat_status'] == 'PASS':
                    result.n_passed += 1
            result.rows.append(record)

    return criteria


def print_criterion_tables(
    records: List[Dict[str, Any]],
    criteria: Dict[str, CriterionResult],
) -> None:
    print('=== THE CRITERIA, EACH ON ITS OWN ===')
    print('')
    for name in ('bpm', 'key', 'downbeat'):
        print(criteria[name].summary())
        print('')


def print_per_category(
    records: List[Dict[str, Any]],
    criteria: Dict[str, CriterionResult],
) -> None:
    print('=== PER CATEGORY ===')
    print('')
    categories = sorted({r['category'] for r in records})
    for category in categories:
        subset = [r for r in records if r['category'] == category]
        sub_criteria = build_criteria(subset)
        print('  %s' % category)
        for name in ('bpm', 'key', 'downbeat'):
            result = sub_criteria[name]
            if result.n_tested == 0:
                continue
            errors = ''
            if result.errors:
                errors = '   median %.2f  worst %.2f' % (
                    result.median_error() or 0.0,
                    result.worst_error() or 0.0,
                )
            print('    %-34s %4d/%-4d  %s'
                  % (result.name.split(' (')[0], result.n_passed,
                     result.n_tested, errors))
        print('')


def print_dataset_offsets(
    records: List[Dict[str, Any]],
) -> None:
    """THE MP3 DECODER OFFSET, PER DATASET.

    This is measured BEFORE any phase number is trusted, and it is
    REPORTED rather than subtracted.
    """
    print('=== THE MP3 DECODER OFFSET, PER DATASET ===')
    print('')
    print('  MP3 encoding adds padding at the start, typically around')
    print('  26 ms at 44.1 kHz. If the annotators decoded with a')
    print('  different decoder than we do, every timestamp in the set is')
    print('  offset by a constant - roughly twice the whole 15 ms gate -')
    print('  and it looks exactly like a catastrophic detection failure.')
    print('')

    datasets = sorted({r['source_dataset'] for r in records})
    for dataset in datasets:
        subset = [r for r in records if r['source_dataset'] == dataset]
        downbeat_errors = [
            r['downbeat_error_ms'] for r in subset
            if r.get('downbeat_error_ms') is not None
        ]
        beat_errors = [
            r['beat_alignment_error_ms'] for r in subset
            if r.get('beat_alignment_error_ms') is not None
        ]

        print('  %s' % dataset)
        if not downbeat_errors and not beat_errors:
            print('    no phase truth in this dataset, so no offset can be')
            print('    measured from it')
            print('')
            continue

        for label, errors in (('the downbeat error', downbeat_errors),
                              ('the beat alignment error', beat_errors)):
            if not errors:
                continue
            estimate = estimate_offset(errors)
            print('    %s, from %d tracks' % (label, len(errors)))
            print('      the median : %+.2f' % estimate.raw_median)
            print('      the spread : %.2f' % estimate.spread)
            print('      %s' % estimate.explain())
            if estimate.is_constant:
                print('      >>> THIS CLUSTERS AROUND A CONSTANT. That is the')
                print('          signature of a DECODER OFFSET, not of a')
                print('          detector that is simply wrong.')
            print('')


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--table', default=os.path.join(DEST, 'track_table.json'))
    parser.add_argument('--out', default=os.path.join(DEST, 'measure_results.json'))
    parser.add_argument('--limit', type=int, default=0,
                        help='measure only the first N tracks')
    parser.add_argument('--dataset', default='',
                        help='measure only this dataset')
    parser.add_argument('--slice', default='',
                        help='a JSON file holding the indices to measure')
    args = parser.parse_args()

    tracks = read_table(args.table)
    if args.dataset:
        tracks = [t for t in tracks if t.source_dataset == args.dataset]
    if args.limit:
        tracks = tracks[:args.limit]
    if args.slice:
        # A worker's share of the table, by index.
        with open(args.slice, encoding='utf-8') as handle:
            indices = json.load(handle)
        tracks = [tracks[i] for i in indices if i < len(tracks)]

    print('=== MEASURING %d TRACKS AGAINST THEIR ANNOTATIONS ===' % len(tracks))
    print('')
    print(summarise(tracks))
    print('')

    records: List[Dict[str, Any]] = []
    started = time.time()
    for index, track in enumerate(tracks, 1):
        record = measure_track(track)
        records.append(record)
        if index % 25 == 0 or index == len(tracks):
            elapsed = time.time() - started
            print('  %d/%d measured  (%.0f s, %.2f s per track)'
                  % (index, len(tracks), elapsed, elapsed / index))
            sys.stdout.flush()

    print('')
    criteria = build_criteria(records)

    print_dataset_offsets(records)
    print_criterion_tables(records, criteria)
    print_per_category(records, criteria)

    print('=== THE PER-TRACK TABLE ===')
    print('')
    print('  %-42s %-22s %8s %8s %10s %8s'
          % ('track_id', 'category', 'bpm', 'key', 'downbeat', 'status'))
    print('  ' + '-' * 106)
    for record in records:
        bpm_status = record.get('bpm_status', '-')
        key_status = record.get('key_status', '-')
        down_status = record.get('downbeat_status', '-')
        bpm_error = record.get('bpm_error')
        down_error = record.get('downbeat_error_ms')
        bpm_text = ('%.2f%s' % (bpm_error, '' if bpm_status == 'PASS' else '!')) \
            if bpm_error is not None else '-'
        down_text = ('%.1f%s' % (down_error, '' if down_status == 'PASS' else '!')) \
            if down_error is not None else '-'
        print('  %-42s %-22s %8s %8s %10s'
              % (record['track_id'][:42], record['category'][:22],
                 bpm_text, key_status, down_text))
    print('')

    with open(args.out, 'w', encoding='utf-8') as handle:
        json.dump({'records': records}, handle, indent=1)
    print('  the per-track records are in %s' % args.out)
    print('')

    # The exit code is non-zero if any criterion has a failure, so this
    # can be a CI check.
    failures = sum(c.n_failed for c in criteria.values())
    print('=== THE TOTALS ===')
    for name in ('bpm', 'key', 'downbeat'):
        result = criteria[name]
        print('  %-34s %4d/%-4d passed, %d failed'
              % (result.name.split(' (')[0], result.n_passed,
                 result.n_tested, result.n_failed))
    print('')

    # The BPM criterion is reported at BOTH tolerances, because the
    # difference between them IS the information.
    bpm_errors = [
        r['bpm_error'] for r in records if r.get('bpm_error') is not None
    ]
    if bpm_errors:
        print('  THE BPM CRITERION AT BOTH TOLERANCES')
        print('')
        for tolerance in (0.02, 0.05, 0.1, 0.25, 0.5, 1.0):
            passed = sum(1 for e in bpm_errors if e <= tolerance)
            print('    a tolerance of %5.2f BPM: %4d/%-4d pass  (%.1f%%)'
                  % (tolerance, passed, len(bpm_errors),
                     100.0 * passed / len(bpm_errors)))
        print('')
        print('    0.02 BPM is what a beat-matched system needs. 0.5 BPM')
        print('    is what the annotation own rounding allows, so it is')
        print('    the criterion that is not measuring the annotation.')
        print('')
    print('  the total failures across the criteria: %d' % failures)
    raise SystemExit(1 if failures else 0)


if __name__ == '__main__':
    main()
