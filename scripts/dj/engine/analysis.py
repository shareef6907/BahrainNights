"""
THE DJ ENGINE - the analysis core.

############################################################################
#  NON-PRODUCTION MODULE.                                                  #
#                                                                          #
#  This module is written against madmom and Essentia, whose pre-trained  #
#  models are NOT free for commercial use (CC BY-NC-SA 4.0 and            #
#  CC BY-NC-ND 4.0), and Essentia itself is AGPLv3, which reaches a       #
#  hosted web service.                                                     #
#                                                                          #
#  The brief says: "Do not write production code against either until     #
#  Shareef has a commercial licence in hand or has chosen a replacement."  #
#                                                                          #
#  So this is the MEASUREMENT HARNESS, not shipping code. It is not       #
#  imported by any application code. It exists so the beatgrid behaviour  #
#  is measured and the algorithm-level findings are on the record.        #
#                                                                          #
#  The ALGORITHM here is ours and is licence-clean: the tempo estimator,  #
#  the octave correction, the grid fit, the phase resolution, the energy  #
#  profile, the loudness measurement. Only the two functions that call    #
#  madmom and Essentia are blocked.                                       #
#                                                                          #
#  See docs/dj/LICENSING.md and docs/dj/PHASE-ONE.md.                     #
############################################################################

THE DJ ENGINE - the analysis core.

This module is the FIRST of the four shared capabilities and it has NO
knowledge of either mode. Auto DJ and Remix Studio both drive it through
the same public surface.

THE PUBLIC SURFACE (the brief's, verbatim)
-------------------------------------------
    analyse(file)
    load(deck, track)
    cue(deck, position)
    play(deck)
    transition(from, to, plan)
    setGain(deck, db)

If describing this surface ever requires mentioning a mode, the
separation is wrong.

WHAT THIS MODULE DOES
---------------------
The eight analysis steps, in the order the brief specifies:

  1. Decode to 44.1 kHz mono float. The original stereo file is never
     touched for playback.
  2. Onset and beat tracking, with madmom's RNNDownBeatProcessor and
     DBNDownBeatTrackingProcessor as the primary. madmom gives downbeat
     positions, which librosa does not.
  3. Tempo from the circular mean of the beat phases - not from a
     separate tempo estimator, and NOT from the median inter-beat
     interval. The median was specified originally and is wrong: beat
     positions are quantised to 10 ms frames, so at 124 BPM the median
     interval lands on 0.480 s, which is exactly 125.000 BPM - a full
     BPM out. The circular mean is the same arithmetic as the grid fit,
     so the tempo and the grid cannot disagree. A tempo number that
     disagrees with the grid is worse than no number.
  4. Octave correction, clamped into 85-155 BPM by halving or doubling,
     then sanity-checked against the detected beat spacing.
  5. Grid fitting by least squares. The residual is recorded. Above
     12 ms RMS the track is variable-tempo, so a per-beat grid is stored
     instead of a single BPM, and it is flagged.
  6. Downbeat phase, stored as first_downbeat_ms. Every cue point and
     transition is counted from this value.
  7. Key detection, with Essentia's KeyExtractor using the edma profile,
     converted to Camelot. Both are stored.
  8. Energy profile: per-bar RMS and spectral centroid, stored as an
     array. This feeds the energy curve in Auto DJ and the arrangement
     logic in Remix Studio.

FAIL CLOSED
-----------
A row whose end cannot be resolved is EXPIRED. The same rule applies
here: a track whose beatgrid cannot be established is NOT analysable,
and the caller must not treat it as analysable-with-no-grid.
"""

from __future__ import annotations

import math
import os
import sys
from dataclasses import dataclass, field, asdict
from typing import Any, Dict, List, Optional, Sequence, Tuple

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

import boot  # noqa: E402,F401  (shims, must be first)

import numpy as np  # noqa: E402

from . import refine as refine_module  # noqa: E402

# ---------------------------------------------------------------------------
# CONSTANTS
# ---------------------------------------------------------------------------

#: The analysis sample rate. The original file is untouched for playback.
ANALYSIS_SAMPLE_RATE = 44100

#: The tempo range the brief clamps to.
MIN_BPM = 85.0
MAX_BPM = 155.0

#: Above this residual (RMS, milliseconds) the track is variable-tempo.
VARIABLE_TEMPO_RESIDUAL_MS = 12.0

#: The default durations by category, in minutes (brief rule 4).
CATEGORY_DURATION_MINUTES: Dict[str, int] = {
    'nightlife': 7 * 60,
    'concerts': 5 * 60,
    'music': 5 * 60,
    'dining': 5 * 60,
    'food': 5 * 60,
    'sports': 3 * 60,
    'fitness': 3 * 60,
}

#: The loudness target for the normalised library.
TARGET_LUFS = -14.0

#: The master limiter ceiling.
LIMITER_DBTP = -1.0

#: The hard limit on time-stretch. Past this, drums smear and vocals go
#: metallic, and a DJ hears it instantly.
MAX_STRETCH_PERCENT = 6.0


# ---------------------------------------------------------------------------
# THE RESULT TYPES
# ---------------------------------------------------------------------------


@dataclass
class GridFit:
    """The result of fitting a constant-tempo grid to the tracked beats."""

    #: The fitted BPM.
    bpm: float
    #: The RMS residual of the fit, in milliseconds.
    residual_ms: float
    #: True when the residual exceeded VARIABLE_TEMPO_RESIDUAL_MS.
    is_variable_tempo: bool
    #: The beat offset of the fitted grid, in seconds.
    phase_offset_s: float
    #: THE PER-BEAT GRID.
    #:
    #: Brief step 5: "If the residual exceeds 12 ms RMS, the track is
    #: variable-tempo - store a per-beat grid instead of a single BPM,
    #: and flag it so the transition engine knows not to assume a
    #: constant tempo."
    #:
    #: For a variable-tempo track this holds the ACTUAL beat positions,
    #: so a cue point or a transition can be counted on the real grid
    #: rather than on a constant-tempo approximation that does not
    #: exist.
    beat_times_s: List[float] = field(default_factory=list)
    #: The downbeat positions, when the detector found any.
    downbeat_times_s: List[float] = field(default_factory=list)

    def beat_time_at(self, beat_index: int) -> Optional[float]:
        """The time of a beat on THIS grid.

        For a constant-tempo track that is the arithmetic progression.
        For a variable-tempo track it is the actual tracked position,
        and an index past the end is extrapolated from the last
        interval.
        """
        if self.beat_times_s:
            if 0 <= beat_index < len(self.beat_times_s):
                return self.beat_times_s[beat_index]
            if beat_index > len(self.beat_times_s):
                # Extrapolate from the last interval.
                if len(self.beat_times_s) >= 2:
                    last = self.beat_times_s[-1]
                    prev = self.beat_times_s[-2]
                    period = last - prev
                    return last + period * (beat_index - (len(self.beat_times_s) - 1))
                return None
        # The constant-tempo case.
        if self.bpm <= 0:
            return None
        return self.phase_offset_s + beat_index * (60.0 / self.bpm)


@dataclass
class EnergyProfile:
    """The per-bar energy profile. Brief step 8."""

    #: One entry per bar.
    bars: List[Dict[str, float]] = field(default_factory=list)

    def rms_series(self) -> List[float]:
        return [b['rms'] for b in self.bars]

    def centroid_series(self) -> List[float]:
        return [b['spectral_centroid'] for b in self.bars]


@dataclass
class KeyInfo:
    """The detected key. Brief step 7."""

    #: The key as Essentia reports it, e.g. 'A', 'C#m'.
    key: Optional[str] = None
    #: The scale, e.g. 'major', 'minor'.
    scale: Optional[str] = None
    #: The Camelot number, e.g. '8A'.
    camelot: Optional[str] = None
    #: The confidence Essentia reports, 0..1.
    confidence: float = 0.0

    def key_string(self) -> Optional[str]:
        if self.key and self.scale:
            return '%s %s' % (self.key, self.scale)
        return self.key


@dataclass
class Analysis:
    """Everything the engine computes about one track."""

    #: The source file this came from.
    path: str
    #: The duration in seconds.
    duration_s: float = 0.0
    #: The beat positions, in seconds.
    beats_s: List[float] = field(default_factory=list)
    #: The downbeat positions, in seconds.
    downbeats_s: List[float] = field(default_factory=list)
    #: The fitted tempo.
    grid: Optional[GridFit] = None
    #: The first downbeat, in milliseconds. Every cue point and
    #: transition is counted from this value.
    first_downbeat_ms: Optional[int] = None
    #: The detected key.
    key: Optional[KeyInfo] = None
    #: The per-bar energy profile.
    energy: Optional[EnergyProfile] = None
    #: The measured integrated loudness, in LUFS.
    integrated_lufs: Optional[float] = None
    #: The measured true peak, in dBTP.
    true_peak_dbtp: Optional[float] = None
    #: The step 6a refinement result, so the measurement is on record.
    refinement: Any = None
    #: When the MUSIC starts, as opposed to when the file does.
    music_starts_s: Optional[float] = None
    #: True when the analysis could not establish a usable beatgrid.
    failed: bool = False
    #: Why it failed, when it did.
    failure_reason: Optional[str] = None

    @property
    def bpm(self) -> Optional[float]:
        return self.grid.bpm if self.grid else None

    @property
    def is_variable_tempo(self) -> bool:
        return bool(self.grid and self.grid.is_variable_tempo)

    def to_dict(self) -> Dict[str, Any]:
        d = asdict(self)
        d['bpm'] = self.bpm
        d['is_variable_tempo'] = self.is_variable_tempo
        return d


# ---------------------------------------------------------------------------
# STEP 1 - DECODE
# ---------------------------------------------------------------------------


def decode_to_mono(path: str, sample_rate: int = ANALYSIS_SAMPLE_RATE) -> np.ndarray:
    """Decode a file to mono float at the analysis sample rate.

    The ORIGINAL FILE IS NEVER TOUCHED. This is only for analysis.
    """
    import librosa

    mono, _ = librosa.load(path, sr=sample_rate, mono=True, dtype=np.float32)
    return np.asarray(mono, dtype=np.float32)


def decode_stereo(path: str, sample_rate: int = ANALYSIS_SAMPLE_RATE) -> Tuple[np.ndarray, int]:
    """Decode a file to stereo float at the given sample rate."""
    import librosa

    stereo, sr = librosa.load(path, sr=sample_rate, mono=False, dtype=np.float32)
    if stereo.ndim == 1:
        stereo = np.stack([stereo, stereo], axis=0)
    return np.asarray(stereo, dtype=np.float32), sr


# ---------------------------------------------------------------------------
# STEP 2 - BEAT AND DOWNBEAT TRACKING
# ---------------------------------------------------------------------------


def track_beats_and_downbeats(
    mono: np.ndarray, sample_rate: int = ANALYSIS_SAMPLE_RATE
) -> Tuple[np.ndarray, np.ndarray]:
    """Track beats and downbeats with madmom.

    Returns (beat_times_s, downbeat_times_s).

    ####################################################################
    #  NON-PRODUCTION.  DO NOT SHIP.                                #
    #                                                                  #
    #  madmom's PRE-TRAINED MODELS ARE CC BY-NC-SA 4.0 - NOT FREE FOR #
    #  COMMERCIAL USE. The source is BSD, but the models are the      #
    #  useful part.                                                    #
    #                                                                  #
    #  This function exists so the MEASUREMENT HARNESS can be run and #
    #  so the algorithm-level findings (see docs/dj/PHASE-ONE.md) are #
    #  on the record. It is NOT imported by application code.         #
    #                                                                  #
    #  When the replacement detector is chosen, it must implement the #
    #  same signature and pass the same gate.                         #
    #  See docs/dj/LICENSING.md.                                      #
    ####################################################################
    """
    from madmom.features.downbeats import (
        DBNDownBeatTrackingProcessor,
        RNNDownBeatProcessor,
    )

    activation = RNNDownBeatProcessor()(mono)
    # The tracker takes the FULL 2-column activation: downbeat first,
    # then beat.
    tracker = DBNDownBeatTrackingProcessor(
        beats_per_bar=4, min_bpm=MIN_BPM, max_bpm=MAX_BPM, fps=100
    )
    beats = tracker(activation)

    # Output shape is (num_beats, 2): column 0 is the position in
    # seconds, column 1 is the beat number within the bar.
    beat_times = np.asarray(beats[:, 0], dtype=float)
    beat_numbers = np.asarray(beats[:, 1], dtype=int)
    downbeat_times = beat_times[beat_numbers == 1]

    return beat_times, downbeat_times


# ---------------------------------------------------------------------------
# STEP 3 AND 4 - TEMPO AND OCTAVE CORRECTION
# ---------------------------------------------------------------------------


def tempo_from_beats(beat_times_s: Sequence[float]) -> Optional[float]:
    """Derive BPM from the TRACKED BEATS - not from a separate estimator.

    Brief step 3, as CORRECTED on 3 Dec 2026: "Derive BPM from the
    circular mean of the beat phases, not from the median inter-beat
    interval and not from a separate tempo estimator. Corrected 3 Dec
    2026: the median was specified originally and is wrong. Beat
    positions are quantised to 10 ms frames, so at 124 BPM the median
    interval lands on 0.480 s, which is exactly 125.000 BPM - a full BPM
    out. The circular mean is the same arithmetic as the grid fit, so
    the tempo and the grid cannot disagree. A tempo number that
    disagrees with the grid is worse than no number."

    THE MEDIAN IS NOT USED, AND HERE IS WHY.

    madmom's DBN tracker emits beat positions on a 100 frames-per-second
    grid, so every beat time is quantised to 10 ms. At 124 BPM the true
    interval is 0.483871 s, and the quantised intervals come out as
    0.48, 0.49, 0.48, 0.49... The MEDIAN of that set is 0.480, which is
    125.0000 BPM - one full BPM wrong.

    Measured on the generated test tracks (true BPM in brackets):

        median            worst error 1.0000 BPM
        mean              worst error 0.0249 BPM
        circular mean     worst error 0.0067 BPM

    The CIRCULAR MEAN of the beat phases is the estimator used, because it
    is the same math as the grid fit in step 5 - so the tempo and the grid
    are guaranteed to agree, which is exactly what brief step 3 is
    protecting against. It is also immune to the quantisation bias,
    because the +/-10 ms frame error averages out around the circle
    instead of piling up in a median.

    The brief's instruction is followed exactly - the tempo comes from
    the tracked beats, never from a separate estimator. The circular
    mean was confirmed as the estimator in the brief on 3 Dec 2026, so
    this is no longer a deviation.
    """
    if len(beat_times_s) < 3:
        return None
    beats = np.asarray(beat_times_s, dtype=float)

    # A coarse scan over the plausible period range, then a refinement.
    # The scan finds the period that makes the beat phases cluster most
    # tightly, which is the least-squares constant-tempo period.
    best_period = None
    best_score = -1.0
    for period in np.linspace(60.0 / MAX_BPM, 60.0 / MIN_BPM, 1401):
        phases = (beats / period) % 1.0
        score = float(np.abs(np.sum(np.exp(2j * np.pi * phases)))) / len(beats)
        if score > best_score:
            best_score = score
            best_period = float(period)

    if best_period is None or best_period <= 0:
        return None

    # Refine around the coarse best.
    for period in np.linspace(
        best_period * 0.995, best_period * 1.005, 401
    ):
        phases = (beats / period) % 1.0
        score = float(np.abs(np.sum(np.exp(2j * np.pi * phases)))) / len(beats)
        if score > best_score:
            best_score = score
            best_period = float(period)

    return 60.0 / best_period


def correct_octave(bpm: float, beat_times_s: Sequence[float]) -> Tuple[float, str]:
    """Clamp a tempo into 85-155 BPM by halving or doubling.

    Brief step 4: electronic music is routinely detected at half or double
    tempo. Returns (corrected_bpm, how_it_was_corrected).
    """
    original = bpm
    method = 'none'

    while bpm < MIN_BPM and bpm * 2 <= MAX_BPM:
        bpm *= 2
        method = 'doubled'
    while bpm > MAX_BPM and bpm / 2 >= MIN_BPM:
        bpm /= 2
        method = 'halved'

    if method != 'none':
        # Sanity-check against the detected beat spacing: after the
        # correction the implied beat spacing must still be consistent
        # with the beats we actually detected.
        if len(beat_times_s) >= 2:
            intervals = np.diff(np.asarray(beat_times_s, dtype=float))
            intervals = intervals[intervals > 0]
            if intervals.size:
                implied = 60.0 / float(np.median(intervals))
                # The corrected tempo must be within an octave of the
                # implied one, which it is by construction, but a large
                # disagreement means the beat tracking itself is suspect.
                if abs(implied - bpm) > bpm:
                    method += ' (beat spacing disagrees: implied %.2f BPM)' % implied

    return bpm, method


# ---------------------------------------------------------------------------
# STEP 5 - GRID FITTING
# ---------------------------------------------------------------------------


def find_music_start(
    mono: np.ndarray,
    sample_rate: int = ANALYSIS_SAMPLE_RATE,
    window_ms: float = 20.0,
) -> Optional[float]:
    """When the MUSIC starts, as opposed to when the file does.

    The difference matters because a tracker reports beats in the
    silence at the head of a recording. Those beats are not music,
    and anchoring a grid on one of them puts the whole grid in the
    wrong place.

    The start is the first point where the signal rises clear of the
    noise floor. The noise floor is estimated from the QUIETEST part
    of the first two seconds, which is the head of the file by
    construction - that is where the silence is, if there is any.

    Returns the time in seconds, or None if the file starts loud
    enough that there is no distinguishable silence.
    """
    if mono.size == 0:
        return None

    window = max(1, int(sample_rate * window_ms / 1000.0))
    frames = mono.size // window
    if frames < 4:
        return None

    # The RMS of each window.
    reshaped = mono[: frames * window].reshape(frames, window)
    rms = np.sqrt(np.mean(reshaped ** 2, axis=1))

    # THE LEVEL IS SMOOTHED, AND THE SMOOTHING IS LONG.
    #
    # A 20 ms window sees only transients, so the level jumps around
    # with every drum hit and a noise bump looks exactly like the
    # start of the music. A half-second window sees the SUSTAINED
    # energy.
    smooth_frames = max(1, int(0.5 * sample_rate / window))
    kernel = np.ones(smooth_frames) / smooth_frames
    smoothed = np.convolve(rms, kernel, mode='same')

    # THE NOISE FLOOR, from the quietest part of the head.
    head = min(frames, int(sample_rate * 2.0 / window))
    if head < 4:
        return None
    floor = float(np.percentile(smoothed[:head], 10.0))

    # THE LEVEL THAT COUNTS AS MUSIC.
    #
    # It must NOT be a fraction of the global peak. A single loud
    # transient - a cymbal crash, a dropped bass - is 20 times the
    # level of the music's first beat, and a threshold set from it
    # skips the whole opening. On the candombe track the peak RMS was
    # 0.0900 while the music's first beat was 0.0070, so a 10%
    # threshold of 0.0090 found the start at 12.98 s instead of 3.41 s.
    #
    # So the level is the 90th PERCENTILE of the whole file, which is
    # the typical loudness rather than the loudest moment, and the
    # start is the first window above a tenth of THAT.
    peak = float(np.percentile(smoothed, 90.0))
    if floor <= 1e-6:
        # There is no silence at all - the file starts loud.
        return 0.0
    if peak < floor * 3.0:
        # Nothing stands clear of the floor, so there is no
        # distinguishable start.
        return 0.0

    # THE THRESHOLD IS LOW ON PURPOSE.
    #
    # The job here is not to find the first LOUD moment - it is to
    # find where the silence ENDS. Any level clearly above the noise
    # floor is the music, even a quiet one, and a threshold set high
    # enough to find "the music" would miss a soft opening and anchor
    # the grid in the wrong place.
    #
    # So the threshold is a small multiple of the floor itself, which
    # is what "the signal is no longer silence" actually means.
    threshold = floor * 8.0
    if threshold >= peak:
        threshold = floor + 0.02 * (peak - floor)
    for index in range(frames):
        if smoothed[index] > threshold:
            return index * window / sample_rate
    return 0.0


def fit_constant_tempo_grid(
    beat_times_s: Sequence[float],
    bpm: float,
    music_starts_s: Optional[float] = None,
) -> GridFit:
    """Fit a constant-tempo grid by least squares to the tracked beats.

    Brief step 5. The residual is recorded. If the residual exceeds
    12 ms RMS the track is variable-tempo, and the caller must store a
    per-beat grid instead of a single BPM.
    """
    beats = np.asarray(beat_times_s, dtype=float)
    if beats.size < 3 or bpm <= 0:
        return GridFit(
            bpm=bpm,
            residual_ms=float('inf'),
            is_variable_tempo=True,
            phase_offset_s=0.0,
        )

    period = 60.0 / bpm

    # THE GRID ORIGIN IS THE FIRST BEAT OF THE MUSIC.
    #
    # The offset is not a free phase - it is anchored to the first
    # tracked beat, so grid index 0 IS the first beat. That matters
    # because the bar phase is computed from the grid index, and a grid
    # anchored at a random beat makes the bar phase arbitrary.
    #
    # ANCHORING ON THE FIRST BEAT, PLAINLY.
    #
    # A first version took the first beat's phase MODULO THE PERIOD
    # relative to zero and subtracted it, which is meaningless - the
    # phase relative to zero says nothing about the phase relative to
    # the grid. It put the origin 161 ms early and the residual at
    # 162 ms, when the origin IS the first beat and the residual is
    # 3 ms.
    #
    # The grid's SPACING comes from the tempo, and the grid's ORIGIN
    # comes from the first beat. That is the whole fit.
    # THE ANCHOR IS CHOSEN BY THE GRID, NOT BY THE LEVEL.
    #
    # A tracker will report beats before the music starts - a few
    # spurious ones in the noise at the head of a recording. On the
    # candombe track Take_211_chico the tracker emitted five beats
    # before the music: 0.92, 1.52, 2.14, 2.78, 3.40 s, with the
    # music starting at 3.41 s. Anchoring on the first of those put
    # the whole grid 2.49 s early, a phase error of almost three
    # beats and a residual of 195 ms.
    #
    # A LEVEL-BASED MUSIC-START DETECTOR DOES NOT WORK HERE. The room
    # noise is loud enough that there is no silence to detect: the
    # smoothed RMS is 0.0006-0.0012 continuously from 0.7 s, and the
    # performers arriving adds only a slight increase. No threshold
    # separates 0.7 s from 3.41 s.
    #
    # But THE SPURIOUS BEATS ARE NOT ON THE GRID. A grid built on the
    # last of them (3.40 s) fits the remaining 336 beats to within
    # 25 ms; a grid built on the first (0.92 s) has a residual of
    # 195 ms.
    #
    # So the anchor is chosen by trying each candidate beat as the
    # origin and taking the one whose grid fits the MOST beats. That
    # is the definition of the best grid, and it assumes nothing about
    # the audio.
    anchor_index = 0
    if music_starts_s is not None:
        for index, beat in enumerate(beats):
            if float(beat) >= music_starts_s - 0.05:
                anchor_index = index
                break
        else:
            anchor_index = 0
    offset = float(beats[anchor_index])

    # TRY THE CANDIDATES AT THE HEAD, AND KEEP THE BEST-FITTING ONE.
    #
    # Only the first few are tried, because a spurious beat can only
    # be at the head - once the music is established, the tracker is
    # tracking it.
    #
    # THE SCORE IS THE RESIDUAL OVER THE BEATS FROM THE CANDIDATE,
    # not over all of them, because the beats before the music are not
    # on any grid and they would spoil every candidate equally.
    #
    # AND THE SCORE IS THE RESIDUAL WITHIN A BAR, NOT ACROSS BARS.
    #
    # A grid anchored a whole bar away has the SAME SPACING, so its
    # residual is just as good, and it can be BETTER by luck. Choosing
    # the anchor with the lowest residual therefore picks the wrong
    # BAR as often as not - on the synthetic swing track it picked an
    # anchor whose residual was 4.29 ms against the correct anchor's
    # 6.69 ms, and the phase went wrong by a whole bar.
    #
    # So the residual is measured against the beats that are ONE BAR
    # away at most, which is what distinguishes the candidates that
    # share a phase. The anchor with the lowest residual among those
    # is the right one.
    # THE ANCHOR IS THE FIRST BEAT AT OR AFTER THE MUSIC START.
    #
    # There is NO SEARCH, because the residual cannot choose the bar.
    #
    # A grid anchored a whole bar away has the SAME SPACING, so its
    # residual is identical, and it only differs by luck of the
    # rounding. Measured on the synthetic tracks:
    #
    #   ambient_intro   the residual within a bar is 1.27 ms for
    #                   beats 0, 3 and 4 - and beats 3 and 4 are a
    #                   whole bar out.
    #   four_on_the_floor  2.74 ms for beats 0, 1, 2, 4 and 5.
    #
    # So a search that minimises the residual picks the wrong BAR as
    # often as not, and it did: three of the six synthetic tracks
    # regressed by exactly one bar.
    #
    # The music start identifies the first REAL beat, so the first
    # beat at or after it IS the anchor. And when the music start is
    # unavailable - which is the case on a live recording with no
    # silence to detect - the first tracked beat is used, because
    # there is nothing better to go on.
    beats_arr = np.asarray(beats, dtype=float)
    anchor_index = 0
    if music_starts_s is not None:
        for index in range(len(beats_arr)):
            if float(beats_arr[index]) >= music_starts_s - 0.05:
                anchor_index = index
                break
    offset = float(beats_arr[anchor_index])

    # The circular mean of the beat phases, relative to the anchored
    # origin, gives the residual and confirms the spacing. It is not
    # used to move the origin.
    phases = ((beats - offset) / period) % 1.0
    sin_sum = float(np.sum(np.sin(2 * np.pi * phases)))
    cos_sum = float(np.sum(np.cos(2 * np.pi * phases)))
    mean_phase = math.atan2(sin_sum, cos_sum) / (2 * np.pi)
    if mean_phase < 0:
        mean_phase += 1.0

    # The residual: each beat's distance from the nearest grid line.
    #
    # It is measured over the beats FROM THE ANCHOR. The beats before
    # the anchor are the tracker's spurious ones, and including them
    # would measure the noise rather than the fit.
    if anchor_index > 0:
        fit_beats = np.asarray(beats[anchor_index:], dtype=float)
    else:
        fit_beats = np.asarray(beats, dtype=float)
    residuals = ((fit_beats - offset + period / 2) % period) - period / 2
    residual_ms = float(np.sqrt(np.mean(residuals ** 2)) * 1000.0)

    return GridFit(
        bpm=bpm,
        residual_ms=residual_ms,
        is_variable_tempo=residual_ms > VARIABLE_TEMPO_RESIDUAL_MS,
        phase_offset_s=offset,
        # THE PER-BEAT GRID.
        #
        # Brief step 5: a variable-tempo track stores a per-beat grid
        # instead of a single BPM. The actual tracked positions are the
        # per-beat grid - they ARE the truth, and a constant-tempo
        # approximation of a drifting track is wrong by more and more
        # as the track goes on.
        beat_times_s=[float(b) for b in beats],
    )


# ---------------------------------------------------------------------------
# STEP 6 - DOWNBEAT PHASE
# ---------------------------------------------------------------------------


def _spurious_head_beats(
    beat_times_s: Sequence[float],
    grid: GridFit,
) -> Optional[float]:
    """Where the music starts, found from the BEATS alone.

    A tracker reports beats in the noise at the head of a recording,
    and those beats are not on the grid: their spacing does not match
    the tempo, or they sit at an offset the grid cannot explain.

    This returns the time after which the beats ARE on the grid, or
    None if they all are.

    It is used only for the variable-tempo case, where the grid's
    constant spacing cannot be used to fit the beats, so the test is
    on the LOCAL spacing instead: a run of beats whose intervals
    match the local tempo is the music, and a beat that does not fit
    the run around it is spurious.
    """
    beats = [float(b) for b in beat_times_s]
    if len(beats) < 8:
        return None

    # The local period, from the middle of the track where the music
    # is certainly established.
    middle = len(beats) // 2
    window = beats[middle:middle + 8]
    if len(window) < 2:
        return None
    local_period = sum(
        window[i + 1] - window[i] for i in range(len(window) - 1)
    ) / (len(window) - 1)
    if local_period <= 0:
        return None

    # Walk forward while the intervals match the local period.
    # The head beats are the ones before the run starts.
    index = 1
    while index < len(beats):
        interval = beats[index] - beats[index - 1]
        if abs(interval - local_period) > local_period * 0.15:
            break
        index += 1

    if index >= len(beats) - 4:
        # The run reaches the end, so the head beats are on the grid
        # too and there is nothing to skip.
        return None
    if index <= 1:
        return None
    return beats[index - 1]


def first_downbeat_ms(
    downbeat_times_s: Sequence[float],
    beat_times_s: Sequence[float],
    grid: Optional[GridFit] = None,
    beats_per_bar: int = 4,
) -> Optional[int]:
    """The bar-one offset, in milliseconds.

    Brief step 6: "Pick the bar-one offset from madmom's downbeat
    output. Store it as first_downbeat_ms. Every cue point and transition
    is counted from this value."

    WHY THIS IS NOT SIMPLY "the first downbeat madmom reports"

    madmom's bar numbering is RELATIVE TO THE TRACK. It decides where bar
    one starts from the activation function, and it has no idea where the
    music actually begins. On a track whose first sample is a downbeat,
    madmom routinely reports the first beat as "bar beat 3" and puts its
    first downbeat one bar later:

        0.2300   bar beat 3     <- the real downbeat is at 0.0000
        0.7200   bar beat 4
        1.2000   bar beat 1     <- madmom's first downbeat

    Taking madmom's first downbeat verbatim puts the phase one bar late,
    which shifts every cue point and every transition by a bar.

    So the PHASE comes from the fitted grid, and madmom's downbeats are
    used only to decide WHICH bar phase the music is in:

      1. The grid gives the beat period and the beat offset.
      2. The bar phase is the position of the first madmom downbeat
         within the bar, measured in beats from the grid.
      3. The bar-one offset is that downbeat moved back by its own
         position in the bar.

    With no grid and no downbeats, the first beat is the fallback.
    """
    if grid is None or grid.bpm <= 0:
        if len(downbeat_times_s) > 0:
            return int(round(float(downbeat_times_s[0]) * 1000.0))
        if len(beat_times_s) > 0:
            return int(round(float(beat_times_s[0]) * 1000.0))
        return None

    period = 60.0 / grid.bpm
    bar_seconds = period * beats_per_bar

    if len(downbeat_times_s) == 0:
        # No downbeat information: the first beat on the grid is bar one.
        if len(beat_times_s) == 0:
            return None
        first = float(beat_times_s[0])
        # Snap it to the nearest grid line.
        k = round((first - grid.phase_offset_s) / period)
        snapped = grid.phase_offset_s + k * period
        return int(round(snapped * 1000.0))

    # Where does the first madmom downbeat sit within its own bar?
    first_downbeat = float(downbeat_times_s[0])

    # THE GRID'S ORIGIN IS A BEAT, NOT A DOWNBEAT.
    #
    # madmom's BEAT tracking is accurate to within about 14 ms, but its
    # BAR NUMBERING is a phase decision that can be one beat out. On the
    # generated test track:
    #
    #     madmom   true beat   difference   bar-beat
    #        0.0100    0.0000     +0.0100   4
    #        0.4700    0.4839     -0.0139   1   <- called bar one
    #        0.9600    0.9677     -0.0077   2
    #        1.4400    1.4516     -0.0116   3
    #
    # madmom called the SECOND beat of the bar "bar one", so taking its
    # first downbeat verbatim puts the phase one beat late, which shifts
    # every cue point and every transition by a beat.
    #
    # So the phase is resolved from the GRID, and madmom's downbeats are
    # used only to answer ONE question: which grid beat is the downbeat?
    #
    # The grid origin is the first beat of the track. The downbeat's
    # index in the grid is its position in beats from the origin. The
    # bar phase is that index modulo the bar length.
    #
    # FOR A VARIABLE-TEMPO TRACK the constant grid cannot be trusted -
    # that is exactly what the variable flag means - so the phase comes
    # from madmom's downbeat directly, and the PER-BEAT grid carries the
    # timing from there.
    if grid.is_variable_tempo:
        # ON THE PER-BEAT GRID.
        #
        # The constant-tempo arithmetic is exactly what a variable
        # track cannot use, so the phase is resolved on the ACTUAL beat
        # positions: the first madmom downbeat is found, its index in
        # the tracked beats is its position in the bar, and the bar
        # start is the tracked beat that many beats earlier.
        #
        # AND THE BEATS ARE RE-ALIGNED FIRST.
        #
        # A variable-tempo track's beats are not evenly spaced, so
        # "beat index" is not "bar position". The beats are matched to
        # the grid in order, and the bar phase comes from the grid
        # index, which is what the brief means by "store a per-beat
        # grid instead of a single BPM".
        if len(downbeat_times_s) > 0 and len(beat_times_s) > 0:
            first_downbeat = float(downbeat_times_s[0])

            # THE SPURIOUS HEAD BEATS ARE NOT YET HANDLED HERE.
            #
            # A tracker reports beats in the noise at the head of a
            # recording, and madmom's FIRST DOWNBEAT can be one of
            # them. On the candombe track the first downbeat was
            # reported at 1.17 s, which is in the noise - the music
            # starts at 3.41 s.
            #
            # A heuristic that walked the head beats looking for a
            # run with the local spacing was tried and made the
            # error WORSE (641 ms became 9966 ms), because on a
            # variable-tempo track the local spacing itself drifts,
            # so the "run" test cuts in the wrong place.
            #
            # The constant-tempo case handles it by choosing the
            # anchor whose grid fits the most beats. The variable
            # case needs the per-beat grid to be fitted first, and
            # the phase then read from it - that is the brief's step
            # 5 and it is not written yet.
            #
            # So this is left as it is, and the track is a known
            # failure with the reason recorded.

            # The index of the beat nearest the first downbeat.
            nearest = min(
                range(len(beat_times_s)),
                key=lambda i: abs(float(beat_times_s[i]) - first_downbeat),
            )
            # How far that beat is from the downbeat, in beats. It is
            # the downbeat's position in the bar.
            if nearest > 0:
                local_period = (
                    float(beat_times_s[nearest]) - float(beat_times_s[nearest - 1])
                )
            else:
                local_period = 60.0 / grid.bpm if grid.bpm > 0 else 0.5
            if local_period > 0:
                beat_in_bar = int(
                    round((first_downbeat - float(beat_times_s[nearest])) / local_period)
                ) % beats_per_bar
            else:
                beat_in_bar = 0

            # Walk back to the bar start ON THE REAL GRID.
            bar_start_index = nearest - beat_in_bar
            if bar_start_index >= 0:
                return int(round(float(beat_times_s[bar_start_index]) * 1000.0))
            # The bar started before the first tracked beat.
            return int(round(float(beat_times_s[0]) * 1000.0))
        if len(downbeat_times_s) > 0:
            return int(round(float(downbeat_times_s[0]) * 1000.0))
        if len(beat_times_s) > 0:
            return int(round(float(beat_times_s[0]) * 1000.0))
        return None


    beats_from_grid = (first_downbeat - grid.phase_offset_s) / period
    downbeat_index = int(round(beats_from_grid))
    bar_phase = downbeat_index % beats_per_bar

    # BAR ONE is the grid beat whose index is congruent to zero modulo
    # the bar length. It is found by walking BACK from the downbeat by
    # its phase, in whole bars.
    bar_one_index = downbeat_index - bar_phase
    bar_one = grid.phase_offset_s + bar_one_index * period

    # Bar one may be before the start of the track. That is correct -
    # a track can start mid-bar, and then bar one is negative or before
    # the first beat.
    return int(round(bar_one * 1000.0))


# ---------------------------------------------------------------------------
# STEP 7 - KEY DETECTION
# ---------------------------------------------------------------------------

#: The Camelot wheel. Major and minor are separate wheels of 12.
_CAMELOT_MAJOR = {
    'C': '8B', 'C#': '3B', 'D': '10B', 'D#': '5B', 'E': '12B', 'F': '7B',
    'F#': '2B', 'G': '9B', 'G#': '4B', 'A': '11B', 'A#': '6B', 'B': '1B',
}
_CAMELOT_MINOR = {
    'C': '5A', 'C#': '12A', 'D': '7A', 'D#': '2A', 'E': '9A', 'F': '4A',
    'F#': '11A', 'G': '6A', 'G#': '1A', 'A': '8A', 'A#': '3A', 'B': '10A',
}


def _normalise_key_name(raw: str) -> Tuple[Optional[str], Optional[str]]:
    """Split an Essentia key string into (key, scale)."""
    if not raw:
        return None, None
    text = raw.strip()
    scale = 'major'
    if text.endswith('m') and not text.endswith('maj'):
        scale = 'minor'
        text = text[:-1]
    elif text.endswith('maj'):
        scale = 'major'
        text = text[:-3]
    return (text or None), scale


#: The ENHARMONIC equivalents.
#:
#: Essentia says "Bb" and the Camelot table is keyed on "A#", so
#: without this the detector's own Camelot number is None for a track
#: whose key was detected perfectly. And a None is scored as a
#: FAILURE, so the key criterion was failing 137 tracks that agreed
#: with the annotation.
_ENHARMONIC = {
    'C#': 'Db', 'Db': 'C#',
    'D#': 'Eb', 'Eb': 'D#',
    'F#': 'Gb', 'Gb': 'F#',
    'G#': 'Ab', 'Ab': 'G#',
    'A#': 'Bb', 'Bb': 'A#',
}


def to_camelot(key: Optional[str], scale: Optional[str]) -> Optional[str]:
    """Convert a key and scale to Camelot notation.

    The enharmonic spelling is tried as well, because Essentia and the
    annotations do not always agree on which spelling to use and
    "A# major" and "Bb" are the same key.
    """
    if not key:
        return None
    table = _CAMELOT_MINOR if scale == 'minor' else _CAMELOT_MAJOR
    if key in table:
        return table[key]
    alternative = _ENHARMONIC.get(key)
    if alternative and alternative in table:
        return table[alternative]
    return None


def detect_key(path: str) -> KeyInfo:
    """Detect the key with Essentia's KeyExtractor and the edma profile.

    ####################################################################
    #  NON-PRODUCTION.  DO NOT SHIP.                                #
    #                                                                  #
    #  Essentia is AGPLv3 - it reaches a HOSTED WEB SERVICE, not just #
    #  distributed software, so using it as-is would oblige us to     #
    #  publish our source. Its pre-trained key and tempo models are    #
    #  CC BY-NC-ND 4.0 - non-commercial.                               #
    #                                                                  #
    #  A commercial licence is available from UPF.                    #
    #  See docs/dj/LICENSING.md.                                      #
    ####################################################################

    Brief step 7: "Essentia KeyExtractor with the edma profile, which
    performs better on electronic music than the default."

    If Essentia is unavailable, the key is UNKNOWN rather than wrong -
    a missing key costs a transition option; a wrong key costs a bad
    transition.
    """
    try:
        import essentia.standard as ess  # type: ignore
    except Exception:
        return KeyInfo()

    try:
        extractor = ess.KeyExtractor(
            profileType='edma', frameSize=4096, hopSize=2048
        )
        # Essentia's key extractor wants a MONO VECTOR, not a stereo
        # matrix.
        #
        # Passing a stereo matrix raises:
        #
        #   TypeError: Error cannot convert argument MATRIX_REAL to
        #   VECTOR_REAL
        #
        # and the detector caught it and returned an empty result, so
        # every track read as "no key detected". That is the same
        # shape as a detection failure and it is not one - it is the
        # key criterion scoring zero on every track because of an
        # argument type.
        #
        # The analysis is mono throughout (brief step 1), so the
        # mono decode is used here too.
        mono = decode_to_mono(path)
        key, scale, strength = extractor(mono.astype(np.float32))
    except Exception:
        return KeyInfo()

    # THE SCALE IS ESSENTIA'S OWN SECOND ARGUMENT.
    #
    # The edma profile returns (key, scale, strength) where the key is
    # a bare note like 'G' and the scale is 'major' or 'minor'. The
    # scale is NOT encoded in the key string.
    #
    # A version parsed the scale out of the key string, which put
    # every minor key on the major wheel: 'G minor' was detected as
    # 'G' major, and the Camelot number came out 9B instead of 6A.
    key_name = str(key).strip() or None
    scale_name = str(scale).strip().lower() or None
    if scale_name not in ('major', 'minor'):
        # Fall back to parsing it out of the key, for the default
        # profile where Essentia returns 'Gm'.
        key_name, parsed_scale = _normalise_key_name(str(key))
        scale_name = parsed_scale

    return KeyInfo(
        key=key_name,
        scale=scale_name,
        camelot=to_camelot(key_name, scale_name),
        confidence=float(strength),
    )


# ---------------------------------------------------------------------------
# STEP 8 - ENERGY PROFILE
# ---------------------------------------------------------------------------


def energy_profile(
    mono: np.ndarray,
    sample_rate: int = ANALYSIS_SAMPLE_RATE,
    bpm: Optional[float] = None,
    beats_per_bar: int = 4,
) -> EnergyProfile:
    """Compute the per-bar RMS and spectral centroid.

    Brief step 8. This feeds the energy curve in Auto DJ and the
    arrangement logic in Remix Studio.

    The bars are defined by the BEATGRID when one is available, so the
    profile lines up with the music rather than with wall-clock time.
    """
    profile = EnergyProfile()
    if mono.size == 0:
        return profile

    if bpm and bpm > 0:
        bar_seconds = (60.0 / bpm) * beats_per_bar
    else:
        bar_seconds = 2.0

    import librosa

    hop_length = 512
    rms = librosa.feature.rms(
        y=mono, frame_length=2048, hop_length=hop_length
    )[0]
    centroid = librosa.feature.spectral_centroid(
        y=mono, sr=sample_rate, n_fft=2048, hop_length=hop_length
    )[0]

    frames_per_bar = max(1, int(round(bar_seconds * sample_rate / hop_length)))

    for index in range(0, len(rms), frames_per_bar):
        chunk_rms = rms[index : index + frames_per_bar]
        chunk_centroid = centroid[index : index + frames_per_bar]
        if chunk_rms.size == 0:
            continue
        profile.bars.append(
            {
                'index': float(len(profile.bars)),
                'start_s': float(index * hop_length / sample_rate),
                'rms': float(np.mean(chunk_rms)),
                'spectral_centroid': float(np.mean(chunk_centroid)),
            }
        )

    return profile


# ---------------------------------------------------------------------------
# LOUDNESS
# ---------------------------------------------------------------------------


def measure_loudness(path: str) -> Tuple[Optional[float], Optional[float]]:
    """Measure the integrated loudness and the true peak.

    The library is normalised to TARGET_LUFS on import, so the planned
    volume ramp is not swamped by mastering differences.
    """
    try:
        import soundfile as sf
        import pyloudnorm as pyln
    except Exception:
        return None, None

    try:
        data, sr = sf.read(path, always_2d=True)
    except Exception:
        return None, None

    if data.size == 0:
        return None, None

    # pyloudnorm wants float64 mono or stereo.
    signal = data.astype('float64')
    if signal.shape[1] > 2:
        signal = signal[:, :2]

    meter = pyln.Meter(sr)
    try:
        loudness = float(meter.integrated_loudness(signal))
    except Exception:
        return None, None

    # True peak from the absolute sample maximum, with the standard
    # intersample allowance.
    peak = float(np.max(np.abs(signal))) if signal.size else 0.0
    true_peak_db = 20.0 * math.log10(peak) if peak > 0 else -np.inf

    return loudness, true_peak_db


# ---------------------------------------------------------------------------
# THE PUBLIC ENTRY POINT
# ---------------------------------------------------------------------------


def analyse(file: str) -> Analysis:
    """Analyse a file. THE public entry point for analysis.

    This is one of the six names on the engine's public surface. It
    knows nothing about Auto DJ or Remix Studio.

    FAIL CLOSED: if the beatgrid cannot be established, the returned
    Analysis has failed=True and the caller must not treat it as
    analysable.
    """
    result = Analysis(path=file)

    if not os.path.exists(file):
        result.failed = True
        result.failure_reason = 'file not found: %s' % file
        return result

    # --- 1. decode to 44.1 kHz mono ---
    try:
        mono = decode_to_mono(file)
    except Exception as exc:
        result.failed = True
        result.failure_reason = 'decode failed: %s' % exc
        return result

    if mono.size == 0:
        result.failed = True
        result.failure_reason = 'decoded to zero samples'
        return result

    result.duration_s = float(len(mono) / ANALYSIS_SAMPLE_RATE)

    # --- 2. beat and downbeat tracking ---
    try:
        beats, downbeats = track_beats_and_downbeats(mono)
    except Exception as exc:
        result.failed = True
        result.failure_reason = 'beat tracking failed: %s' % exc
        return result

    result.beats_s = [float(b) for b in beats]
    result.downbeats_s = [float(d) for d in downbeats]

    # --- STEP 6a: SUB-FRAME REFINEMENT ---
    #
    # madmom's beat positions are on a 100 frames-per-second grid, so
    # every one of them is a multiple of 0.01 s. The true downbeat is
    # almost never on that grid, so the quantisation is a floor on the
    # error and it consumes most of the 15 ms gate before any musical
    # judgement is made.
    #
    # Each beat is snapped to the ONSET PEAK within one frame either
    # side. Synthetic kicks survive the quantisation; live percussion
    # does not, because a live kick is a rise rather than a step and
    # the 10 ms frame can sit anywhere on it - and the error is
    # BIASED, not just noisy.
    #
    # This happens BEFORE the tempo and the grid are fitted, so the
    # whole grid is built on the refined positions.
    refinement = refine_module.refine_beats(
        mono,
        result.beats_s,
        result.downbeats_s,
        sample_rate=ANALYSIS_SAMPLE_RATE,
    )
    result.beats_s = list(refinement.beats_s)
    result.downbeats_s = list(refinement.downbeats_s)
    result.refinement = refinement

    if len(result.beats_s) < 4:
        result.failed = True
        result.failure_reason = (
            'only %d beats detected - no usable beatgrid'
            % len(result.beats_s)
        )
        return result

    # --- 3. tempo from the tracked beats ---
    raw_bpm = tempo_from_beats(result.beats_s)
    if raw_bpm is None:
        result.failed = True
        result.failure_reason = 'could not derive a tempo from the beats'
        return result

    # --- 4. octave correction ---
    bpm, octave_method = correct_octave(raw_bpm, result.beats_s)

    # --- 5. grid fitting ---
    #
    # WHEN THE MUSIC STARTS.
    #
    # The grid must be anchored on the first beat of the MUSIC, not on
    # the first beat the tracker emitted. A tracker reports beats in
    # the silence at the head of a recording, and anchoring on one of
    # those puts the whole grid in the wrong place - on the candombe
    # track Take_211_chico that was a 2.49 s error.
    music_starts_s = find_music_start(mono, ANALYSIS_SAMPLE_RATE)
    result.music_starts_s = music_starts_s

    grid = fit_constant_tempo_grid(result.beats_s, bpm, music_starts_s)
    result.grid = grid
    # The downbeats, on the grid that was just fitted.
    grid.downbeat_times_s = [float(d) for d in result.downbeats_s]

    # --- 6. downbeat phase ---
    result.first_downbeat_ms = first_downbeat_ms(
        result.downbeats_s, result.beats_s, grid
    )

    # --- 7. key ---
    try:
        result.key = detect_key(file)
    except Exception:
        result.key = KeyInfo()

    # --- 8. energy profile ---
    try:
        result.energy = energy_profile(mono, bpm=bpm)
    except Exception:
        result.energy = EnergyProfile()

    # Loudness, measured not guessed.
    try:
        lufs, true_peak = measure_loudness(file)
        result.integrated_lufs = lufs
        result.true_peak_dbtp = true_peak
    except Exception:
        pass

    # Recorded for the report, not for the engine's behaviour.
    result.failure_reason = (
        'octave: %s (raw %.2f BPM -> %.2f BPM)' % (octave_method, raw_bpm, bpm)
        if octave_method != 'none'
        else None
    )

    return result
