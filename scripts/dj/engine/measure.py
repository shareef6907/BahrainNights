"""
THE MEASUREMENT HARNESS.

Measures the analyser against the normalised track table, per criterion
and per category, and NEVER reports a single aggregate pass count.

THE CRITERIA
-------------
  BPM exact             the detected tempo against the annotated tempo
  Key correct           the detected key against the annotated key
  Downbeat within 15ms  the detected phase against the annotated phase

A track is only in a criterion's denominator if it HAS TRUTH FOR THAT
CRITERION. A key dataset has no downbeat truth, so it is not a
downbeat test - not a pass, not a fail, simply not in the test.

THE MP3 DECODER OFFSET
----------------------
MP3 encoding adds padding at the start, typically around 26 ms at
44.1 kHz. If the annotators decoded with a DIFFERENT decoder than we
do, every timestamp in the dataset is offset by a constant - roughly
twice the whole 15 ms gate - and the whole dataset fails for a reason
that is not about detection at all.

That failure looks EXACTLY like a catastrophic detection failure and
it is not one. So before any phase number is trusted, the error
distribution is measured per dataset:

  - if the errors CLUSTER AROUND A CONSTANT NON-ZERO OFFSET rather
    than scattering around zero, that is a decoder offset
  - the offset is REPORTED, not silently subtracted

THE OFFSET IS REPORTED, NEVER SILENTLY CORRECTED
-------------------------------------------------
Subtracting a fitted offset would make the numbers look better and
would hide the fact that the harness and the annotation disagree about
where zero is. The offset is measured, printed, and the measurement
is done on BOTH the raw and the offset-corrected values so the reader
can see exactly what it is worth.
"""

from __future__ import annotations

import math
import os
import statistics
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence

import numpy as np

#: The downbeat gate, from the brief.
DOWNBEAT_TOLERANCE_MS = 15.0

#: The BPM tolerance.
#:
#: "BPM exact" cannot mean bit-identical, and the reason is measured
#: rather than assumed. 1,937 of the 1,967 annotated tempos are WHOLE
#: NUMBERS, because Beatport stores the tempo as an integer. So the
#: annotation is a ROUNDED label and the detector is measuring a real
#: signal - they cannot agree exactly.
#:
#: The rounding allows up to 0.5 BPM of difference, and 1,494 of the
#: 1,937 whole-number annotations are within 0.5 BPM of the detection.
#:
#: So the criterion is stated in TWO parts:
#:
#:   1. THE TOLERANCE IS THE ANNOTATION'S OWN ROUNDING, 0.5 BPM.
#:      A tighter tolerance measures the annotation rather than the
#:      detector.
#:
#:   2. AND A TIGHT TOLERANCE IS REPORTED ALONGSIDE IT, because the
#:      difference between the two numbers IS the information. A
#:      detector that is 0.03 BPM out is doing something a DJ would
#:      never hear, and a detector that is 0.4 BPM out is at the edge
#:      of the annotation's own precision.
#:
#: The phase each implies over a 32-beat blend:
#:   0.02 BPM ->   5.2 ms   (34% of the 15 ms gate)
#:   0.05 BPM ->  12.9 ms   (86%)
#:   0.50 BPM -> 129.0 ms   (860%)
BPM_TOLERANCE = 0.5

#: The tolerance a beat-matched DJ system needs, which is much
#: tighter, and which the report also carries.
BPM_TOLERANCE_STRICT = 0.02


@dataclass
class CriterionResult:
    """The result for ONE criterion over a set of tracks."""

    name: str
    #: How many tracks were tested - the tracks that HAVE truth.
    n_tested: int = 0
    #: How many met the criterion.
    n_passed: int = 0
    #: How many failed, of which these are KNOWN and diagnosed.
    n_failed_known: int = 0
    #: The per-track records.
    rows: List[Dict[str, Any]] = field(default_factory=list)
    #: The errors, in the criterion's own unit.
    errors: List[float] = field(default_factory=list)
    #: The notes on the failures.
    known_reasons: List[str] = field(default_factory=list)

    @property
    def n_failed(self) -> int:
        return self.n_tested - self.n_passed

    def worst_error(self) -> Optional[float]:
        return max(self.errors) if self.errors else None

    def median_error(self) -> Optional[float]:
        return statistics.median(self.errors) if self.errors else None

    def mean_error(self) -> Optional[float]:
        return statistics.mean(self.errors) if self.errors else None

    def error_percentiles(self) -> Dict[str, float]:
        if not self.errors:
            return {}
        ordered = sorted(self.errors)
        def at(fraction: float) -> float:
            index = min(len(ordered) - 1, int(fraction * len(ordered)))
            return ordered[index]
        return {
            'p05': at(0.05),
            'p25': at(0.25),
            'p50': at(0.50),
            'p75': at(0.75),
            'p95': at(0.95),
        }

    def summary(self) -> str:
        lines = []
        lines.append('  %s' % self.name)
        lines.append('    n tested : %d' % self.n_tested)
        lines.append('    n passed : %d' % self.n_passed)
        lines.append('    n failed : %d  (of which known: %d)'
                     % (self.n_failed, self.n_failed_known))
        if self.errors:
            worst = self.worst_error()
            lines.append('    the error distribution')
            lines.append('      the median : %.2f' % (self.median_error() or 0.0))
            lines.append('      the mean   : %.2f' % (self.mean_error() or 0.0))
            lines.append('      the worst  : %.2f' % (worst or 0.0))
            percentiles = self.error_percentiles()
            if percentiles:
                lines.append('      p05 %.2f   p25 %.2f   p50 %.2f   p75 %.2f   p95 %.2f'
                             % (percentiles['p05'], percentiles['p25'],
                                percentiles['p50'], percentiles['p75'],
                                percentiles['p95']))
        return '\n'.join(lines)


@dataclass
class OffsetEstimate:
    """A suspected constant offset, from a set of errors."""

    #: The offset, in the error's unit, that centres the errors on zero.
    offset: float = 0.0
    #: The spread of the errors AFTER the offset is removed.
    spread: float = 0.0
    #: The median of the raw errors.
    raw_median: float = 0.0
    #: The number of errors the estimate came from.
    n: int = 0
    #: True when the errors cluster far more tightly than they spread.
    is_constant: bool = False

    def explain(self) -> str:
        if self.n == 0:
            return 'no errors, no offset estimated'
        return (
            'a constant offset of %+.2f with a spread of %.2f after it is '
            'removed, from %d measurements'
            % (self.offset, self.spread, self.n)
        )


def estimate_offset(errors: Sequence[float]) -> OffsetEstimate:
    """Is the error a CONSTANT offset, or scatter around zero?

    The test: if removing the median makes the errors much tighter
    than they were, the errors were clustered around a constant rather
    than scattered around zero.

    That is the signature of a decoder offset. It is NOT the signature
    of a detector that is simply wrong on some tracks.
    """
    if not errors:
        return OffsetEstimate()

    values = list(errors)
    raw_median = statistics.median(values)
    raw_spread = statistics.pstdev(values) if len(values) > 1 else 0.0

    centred = [v - raw_median for v in values]
    centred_spread = statistics.pstdev(centred) if len(centred) > 1 else 0.0

    # A constant offset means the errors cluster TIGHTLY around one
    # value. The ratio of the raw spread to the centred spread says
    # how much of the spread the constant explains.
    if centred_spread < 1e-9:
        ratio = float('inf') if raw_spread > 1e-9 else 1.0
    else:
        ratio = raw_spread / centred_spread

    is_constant = (
        abs(raw_median) > 3.0
        and centred_spread < max(1.0, 0.25 * abs(raw_median))
    )

    return OffsetEstimate(
        offset=raw_median,
        spread=centred_spread,
        raw_median=raw_median,
        n=len(values),
        is_constant=is_constant,
    )


def nearest_beat_error(
    detected_beats: Sequence[float],
    truth_beats: Sequence[float],
) -> Optional[float]:
    """The error against the nearest truth beat, in milliseconds.

    This is the BEAT alignment error, which is what the sub-frame
    refinement is supposed to reduce.
    """
    if not detected_beats or not truth_beats:
        return None
    truth = np.asarray(truth_beats, dtype=float)
    errors = []
    for beat in detected_beats:
        index = int(np.argmin(np.abs(truth - float(beat))))
        errors.append((float(beat) - float(truth[index])) * 1000.0)
    return float(statistics.median(errors))
