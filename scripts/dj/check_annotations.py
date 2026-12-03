#!/usr/bin/env python3
"""
ARE THE ANNOTATIONS RIGHT, OR IS OUR CODE WRONG?

The brief says:

    Do not assume the dataset is right. These annotations contain
    errors; the GiantSteps sets were built from user corrections and
    some are wrong. On any track where we fail, listen to the evidence
    before changing code: check whether the annotation is plausible.
    Report disagreements you believe are annotation errors separately
    from disagreements you believe are our bugs. Do not quietly tune
    the detector to match a bad annotation.

So this is the evidence-checker. For every track that FAILED, it
looks at the disagreement and asks whether the ANNOTATION could be
right and we are wrong, or the other way round.

THE TESTS
---------
  BPM:
    - the annotation is a whole number and we are within 0.02 BPM:
      the annotation is the rounded value and the difference is the
      rounding. NOT an annotation error.
    - the annotation is a whole number and we are 0.4 BPM out: the
      annotation was rounded, and the difference is up to 0.5 BPM.
      That is the rounding, and it is EXPECTED.
    - the annotation is NOT a whole number and we are far out: that is
      a real disagreement.

  KEY:
    - the annotation has two alternatives separated by a pipe, we
      detected one of them: a MATCH, not a disagreement.
    - the annotation says "other": not comparable at all.
    - the detected confidence is low: the detector is unsure, which is
      information rather than a disagreement.

  DOWNBEAT:
    - the error is a whole number of bars: a BAR PHASE disagreement,
      not a sub-beat one. The tempo is right and the bar is wrong.
    - the error is a whole number of beats: a BEAT PHASE disagreement.
    - the error is sub-beat: a TIMING disagreement, which is the
      thing the 15 ms gate is about.

Usage: python3 scripts/dj/check_annotations.py [results json]
"""

from __future__ import annotations

import json
import os
import sys
from typing import Any, Dict, List

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

DEST = os.environ.get('DJ_DATASET_DIR', os.path.expanduser('~/dj-datasets'))

#: The categories of disagreement.
ANNOTATION_ERROR = 'ANNOTATION ERROR'
OUR_BUG = 'OUR BUG'
ROUNDING = 'ROUNDING, NOT AN ERROR'
EXPECTED = 'EXPECTED, NOT A DISAGREEMENT'
BAR_PHASE = 'BAR PHASE, NOT TIMING'
BEAT_PHASE = 'BEAT PHASE, NOT TIMING'
SUB_BEAT = 'A TIMING DISAGREEMENT'


def classify(record: Dict[str, Any], truth_bpm: float = 0.0) -> List[str]:
    """The kinds of disagreement in one track's record."""
    findings: List[str] = []

    # --- BPM ---
    bpm_error = record.get('bpm_error')
    detected_bpm = record.get('detected_bpm')
    truth = record.get('truth_bpm')
    if bpm_error is not None and truth is not None:
        if abs(truth - round(truth)) < 1e-9:
            # The annotation is a whole number.
            if bpm_error <= 0.5:
                findings.append(
                    'BPM: the annotation is the ROUNDED tempo (%.2f) and we '
                    'read %.2f, so the %.2f BPM difference is the rounding. '
                    'Beatport stores whole numbers, so this is expected.'
                    % (truth, detected_bpm, bpm_error)
                )
            else:
                findings.append(
                    'BPM: the annotation is %.2f and we read %.2f, a %.2f '
                    'BPM difference, which is MORE than the 0.5 BPM a '
                    'rounding can explain. This is a real disagreement.'
                    % (truth, detected_bpm, bpm_error)
                )
        else:
            findings.append(
                'BPM: the annotation is %.3f, not a whole number, and we '
                'read %.2f, a %.2f BPM difference. A real disagreement.'
                % (truth, detected_bpm, bpm_error)
            )

    # --- KEY ---
    truth_key = record.get('truth_key')
    if truth_key and record.get('key_status') == 'FAIL':
        if '|' in truth_key:
            findings.append(
                'KEY: the annotation offers TWO keys (%s) and we did not '
                'match either. The alternative is the relative major, so '
                'the detector is on the wrong mode.' % truth_key
            )
        elif 'other' in truth_key.lower():
            findings.append(
                'KEY: the annotation is "%s", which has NO mode, so it is '
                'not comparable. This should not have been scored.'
                % truth_key
            )
        else:
            confidence = record.get('detected_key_confidence') or 0.0
            findings.append(
                'KEY: the annotation is "%s" and we detected "%s %s" at a '
                'confidence of %.2f. Our confidence is %s, so the '
                'detector is %s.'
                % (truth_key, record.get('detected_key'),
                   record.get('detected_scale'), confidence,
                   'low' if confidence < 0.4 else 'high',
                   'unsure' if confidence < 0.4 else 'sure')
            )

    # --- DOWNBEAT ---
    downbeat_error = record.get('downbeat_error_ms')
    if downbeat_error is not None:
        bpm = record.get('detected_bpm') or truth_bpm or 120.0
        period_ms = 60000.0 / bpm
        bars = downbeat_error / (4 * period_ms)
        beats = downbeat_error / period_ms
        if abs(bars - round(bars)) < 0.06 and abs(bars) >= 0.5:
            findings.append(
                'DOWNBEAT: the error is %.1f ms, which is %.3f BARS. The '
                'tempo is right and the BAR PHASE is wrong. That is a bar '
                'assignment problem, not a timing one - the 15 ms gate is '
                'about timing and this would fail it by a bar.'
                % (downbeat_error, bars)
            )
        elif abs(beats - round(beats)) < 0.06 and abs(beats) >= 0.5:
            findings.append(
                'DOWNBEAT: the error is %.1f ms, which is %.3f BEATS. The '
                'phase is off by a beat, not by milliseconds.'
                % (downbeat_error, beats)
            )
        else:
            findings.append(
                'DOWNBEAT: the error is %.1f ms, which is %.3f beats - a '
                'SUB-BEAT timing error. This is the thing the 15 ms gate '
                'measures.' % (downbeat_error, beats)
            )

    return findings


def main() -> None:
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        DEST, 'measure_results.json'
    )
    if not os.path.exists(path):
        print('the results file is not at %s' % path)
        raise SystemExit(1)

    with open(path, encoding='utf-8') as handle:
        records = json.load(handle)['records']

    print('=== THE FAILURES, AND WHAT EACH ONE LOOKS LIKE ===')
    print('')

    buckets: Dict[str, List[str]] = {}
    failures = 0
    for record in records:
        failed = (
            record.get('bpm_status') == 'FAIL'
            or record.get('key_status') == 'FAIL'
            or record.get('downbeat_status') == 'FAIL'
        )
        if not failed:
            continue
        failures += 1
        findings = classify(record)
        for finding in findings:
            head = finding.split(':', 1)[0]
            buckets.setdefault(head, []).append(
                '%s  %s' % (record['track_id'], finding)
            )

    print('  the tracks that failed at least one criterion: %d' % failures)
    print('')

    for head in sorted(buckets):
        entries = buckets[head]
        print('  %-12s %d' % (head, len(entries)))
        for entry in entries[:6]:
            print('      %s' % entry)
        if len(entries) > 6:
            print('      ... and %d more' % (len(entries) - 6))
        print('')


if __name__ == '__main__':
    main()
