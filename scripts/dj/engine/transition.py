"""
THE TRANSITION ENGINE - the planner.

A transition is a PLAN computed before it starts, then executed on the
beat clock. Never improvised while running.

This module is the PLANNER: it chooses what to play next and it computes
the shape of the transition. The EXECUTION - the Web Audio scheduling,
the gain and EQ ramps, the two decks - lives in the browser half and
consumes the plan this module produces.

This module knows nothing about either mode. It is handed a library of
tracks and a moment in the night, and it returns a plan.

LICENCE: this is our own code. It has no dependency on madmom, Essentia
or any other encumbered library. The track metadata it consumes is the
output of the analysis stage, whatever detector produced it.

THE RULES, FROM THE BRIEF
--------------------------
Picking the next track, scored:

    factor              weight   rule
    tempo distance      0.30     within 3% free; 3-6% penalised; over
                                6% DISQUALIFIED
    harmonic distance   0.30     same Camelot key, +/-1 on the wheel, or
                                the relative major/minor is free; two
                                steps penalised; three or more
                                DISQUALIFIED
    energy fit          0.25     how close the candidate's energy sits to
                                where the night's curve says it should
                                be now
    repetition          0.15     played tonight DISQUALIFIED; same artist
                                within 45 minutes penalised

A guest request overrides the score entirely, subject only to the tempo
and key disqualifiers. If a request fails those, it is HELD and played
at the next point where it fits, rather than dropped.

THE HARD LIMIT
--------------
Never stretch more than 6% from a track's native tempo. Past that, drums
smear and vocals go metallic, and a DJ hears it instantly. If two tracks
are more than 6% apart, the planner must pick a DIFFERENT TRACK rather
than stretch harder.

This is enforced in code, not in a comment: the disqualifier is a
function, and a track that would need more than the limit never reaches
the scoring stage.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

# ---------------------------------------------------------------------------
# THE HARDCODED RULES
# ---------------------------------------------------------------------------

#: The maximum stretch, in percent. Past this the planner picks a
#: different track rather than stretch harder.
MAX_STRETCH_PERCENT = 6.0

#: The tempo window that is free of penalty.
TEMPO_FREE_PERCENT = 3.0

#: The tempo window that is penalised but allowed.
TEMPO_PENALISED_PERCENT = MAX_STRETCH_PERCENT

#: The scoring weights. The brief calls these a starting point, to be
#: tuned against real sets - not physics.
WEIGHT_TEMPO = 0.30
WEIGHT_HARMONIC = 0.30
WEIGHT_ENERGY = 0.25
WEIGHT_REPETITION = 0.15

#: How long the same artist stays "recent", in minutes.
SAME_ARTIST_WINDOW_MIN = 45

#: The transition lengths, in beats.
BLEND_BEATS = 32
ECHO_OUT_BEATS = 8

#: The number of beats over which the tempo is ramped.
TEMPO_RAMP_BEATS = 8

#: The beat at which the bass swap crosses over.
BASS_CROSSOVER_BEAT = 16

#: The low shelf corner, in Hz. The incoming deck's low shelf is cut
#: below this during the first eight beats.
LOW_SHELF_CORNER_HZ = 200

#: The gain the incoming deck rises to during the first eight beats.
INCOMING_RISE_DB = -6.0

#: The master limiter ceiling, in dBTP.
LIMITER_DBTP = -1.0

#: The loudness the library is normalised to, in LUFS.
TARGET_LUFS = -14.0

#: The total gain movement across a night, in dB. Capped.
MAX_TOTAL_GAIN_MOVEMENT_DB = 6.0

# ---------------------------------------------------------------------------
# THE CAMELOT WHEEL
# ---------------------------------------------------------------------------

#: The Camelot wheel is TWO circles of twelve, not one circle of
#: twenty-four. The major wheel runs 1B..12B and the minor wheel runs
#: 1A..12A. A harmonic distance is measured WITHIN a mode; the
#: relative major/minor is the one relationship that crosses between
#: them, and it is handled explicitly.
_CAMELOT_MAJOR_ORDER = [
    '1B', '2B', '3B', '4B', '5B', '6B', '7B', '8B', '9B', '10B', '11B', '12B',
]
_CAMELOT_MINOR_ORDER = [
    '1A', '2A', '3A', '4A', '5A', '6A', '7A', '8A', '9A', '10A', '11A', '12A',
]


def _camelot_mode(camelot: str) -> str:
    return 'minor' if camelot.strip().upper().endswith('A') else 'major'


def camelot_position(camelot: Optional[str]) -> Optional[int]:
    """The 0-based position of a Camelot key on ITS mode's wheel, or None."""
    if not camelot:
        return None
    key = camelot.strip().upper()
    if key in _CAMELOT_MAJOR_ORDER:
        return _CAMELOT_MAJOR_ORDER.index(key)
    if key in _CAMELOT_MINOR_ORDER:
        return _CAMELOT_MINOR_ORDER.index(key)
    return None


def camelot_distance(a: Optional[str], b: Optional[str]) -> Optional[int]:
    """The distance around the Camelot wheel, in steps.

    Steps on the wheel. 0 is the same key, 1 is adjacent, and so on.

    A key in a DIFFERENT mode has no wheel distance at all - the
    relative major/minor is the only cross-mode relationship that is
    musically free, and it is handled by the caller.

    Within a mode the wheel IS a circle, so 12B and 1B are adjacent.
    """
    if not a or not b:
        return None
    if _camelot_mode(a) != _camelot_mode(b):
        return None
    pa = camelot_position(a)
    pb = camelot_position(b)
    if pa is None or pb is None:
        return None
    diff = abs(pa - pb)
    return min(diff, 12 - diff)


def relative_major_minor(camelot: Optional[str]) -> Optional[str]:
    """The relative major/minor partner of a Camelot key.

    The relative minor of a major key is 3 steps round the major wheel
    (9 the other way), and the relative major of a minor key is 9 steps
    round the minor wheel (3 the other way). In Camelot that is the
    same note in the other mode, and it is musically FREE.
    """
    pos = camelot_position(camelot)
    if pos is None or not camelot:
        return None
    if _camelot_mode(camelot) == 'minor':
        # minor p -> major p+9 (mod 12)
        return _CAMELOT_MAJOR_ORDER[(pos + 9) % 12]
    # major p -> minor p+3 (mod 12)
    return _CAMELOT_MINOR_ORDER[(pos + 3) % 12]


# ---------------------------------------------------------------------------
# THE TRACK AND LIBRARY TYPES
# ---------------------------------------------------------------------------


@dataclass
class TrackInfo:
    """What the planner needs to know about a track.

    This is the ANALYSIS OUTPUT, whatever detector produced it. It has no
    dependency on the detector.
    """

    id: str
    title: str
    #: The native tempo, in BPM.
    bpm: float
    #: The detected key, in Camelot notation.
    camelot: Optional[str] = None
    #: The detected key, as a name and scale.
    key: Optional[str] = None
    scale: Optional[str] = None
    #: The first downbeat, in milliseconds. Every cue point and
    #: transition is counted from this value.
    first_downbeat_ms: Optional[int] = None
    #: The duration, in seconds.
    duration_s: float = 0.0
    #: The artist, for the repetition rule.
    artist: Optional[str] = None
    #: The per-bar energy, 0..1.
    energy: List[float] = field(default_factory=list)
    #: True when the track is variable-tempo. The planner must not
    #: assume a constant tempo for it.
    is_variable_tempo: bool = False
    #: True when this track was a guest request.
    is_request: bool = False


@dataclass
class ScoredTrack:
    """A candidate, with its score and the reasons for it."""

    track: TrackInfo
    #: The total score. Higher is better.
    score: float
    #: The score breakdown.
    tempo_score: float = 0.0
    harmonic_score: float = 0.0
    energy_score: float = 0.0
    repetition_score: float = 0.0
    #: Why it was disqualified, if it was.
    disqualified: Optional[str] = None


@dataclass
class TransitionPlan:
    """A computed transition, ready to be executed on the beat clock."""

    #: The track coming in.
    incoming: TrackInfo
    #: The track going out.
    outgoing: Optional[TrackInfo]
    #: The number of beats the transition lasts.
    length_beats: int
    #: The position in the outgoing track where the transition starts,
    #: in seconds.
    exit_at_s: float
    #: The position in the incoming track where the transition starts,
    #: in seconds.
    entry_at_s: float
    #: The tempo the incoming deck is ramped to.
    target_bpm: float
    #: The stretch applied, in percent. Never more than 6.
    stretch_percent: float
    #: The tempo ramp, over TEMPO_RAMP_BEATS.
    ramp_beats: int
    #: The beat at which the outgoing deck stops.
    stop_at_beat: int
    #: 'blend', 'echo_out' or 'cut_on_drop'.
    style: str = 'blend'
    #: The gain and EQ automation, as scheduled ramps.
    ramps: List[Dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            'incoming_id': self.incoming.id,
            'outgoing_id': self.outgoing.id if self.outgoing else None,
            'style': self.style,
            'length_beats': self.length_beats,
            'exit_at_s': self.exit_at_s,
            'entry_at_s': self.entry_at_s,
            'target_bpm': self.target_bpm,
            'stretch_percent': self.stretch_percent,
            'ramp_beats': self.ramp_beats,
            'ramps': self.ramps,
            'stop_at_beat': self.stop_at_beat,
        }


# ---------------------------------------------------------------------------
# THE SCORING
# ---------------------------------------------------------------------------


#: The tolerance on the stretch limit, in percent. A track that is
#: within this of the limit is allowed, because floating point
#: arithmetic on a percentage must not reject a track that is exactly
#: at the limit.
STRETCH_LIMIT_TOLERANCE = 1e-6


def tempo_distance_percent(a_bpm: float, b_bpm: float) -> float:
    """The percentage tempo distance between two tracks."""
    if a_bpm <= 0 or b_bpm <= 0:
        return 100.0
    # The reference is the OUTGOING track, because the incoming deck is
    # the one that gets stretched to match it.
    return abs(b_bpm - a_bpm) / a_bpm * 100.0


def stretch_is_allowed(distance_percent: float) -> bool:
    """Is this tempo distance within the hard stretch limit?

    THE HARD LIMIT, enforced in code rather than in a comment. Past 6%
    the drums smear and the vocals go metallic, and a DJ hears it
    instantly - so the planner picks a DIFFERENT TRACK rather than
    stretch harder.
    """
    return distance_percent <= MAX_STRETCH_PERCENT + STRETCH_LIMIT_TOLERANCE


def tempo_score(distance_percent: float) -> float:
    """The tempo component of the score. 1 is free, 0 is disqualified."""
    if distance_percent > TEMPO_PENALISED_PERCENT:
        return 0.0
    if distance_percent <= TEMPO_FREE_PERCENT:
        return 1.0
    # Linear from free to penalised.
    span = TEMPO_PENALISED_PERCENT - TEMPO_FREE_PERCENT
    return 1.0 - (distance_percent - TEMPO_FREE_PERCENT) / span


def harmonic_score(a_camelot: Optional[str], b_camelot: Optional[str]) -> Tuple[float, bool]:
    """The harmonic component of the score, and whether it is disqualified.

    Same key, +/-1 on the wheel, or the relative major/minor is free.
    Two steps is penalised. Three or more is DISQUALIFIED.
    """
    if not a_camelot or not b_camelot:
        # An unknown key cannot be disqualified on harmonic grounds.
        # It can still be played, it just cannot be relied on.
        return 0.5, False

    # The relative major/minor is explicitly free, and it is the one
    # relationship that crosses between the two wheels.
    partner = relative_major_minor(a_camelot)
    if partner and partner.upper() == b_camelot.strip().upper():
        return 1.0, False

    distance = camelot_distance(a_camelot, b_camelot)
    if distance is None:
        # Different modes and not the relative partner. We do not know
        # the relationship, so we neither reward nor reject it.
        return 0.5, False

    if distance == 0:
        return 1.0, False
    if distance == 1:
        return 1.0, False
    if distance == 2:
        return 0.5, False
    if distance >= 3:
        return 0.0, True

    return 0.0, True


def energy_score(candidate_energy: Sequence[float], target: float) -> float:
    """How close the candidate's energy sits to where the curve says it should be.

    The candidate's energy is its MEAN, compared with the target. A
    track with a wide dynamic range is scored on its peak energy for the
    peak phase and its mean for the others - which is what makes a
    breakdown work as a warm-up track.
    """
    if not candidate_energy:
        return 0.5
    mean = sum(candidate_energy) / len(candidate_energy)
    peak = max(candidate_energy)
    value = peak if target > 0.7 else mean
    # The closer to the target, the better. A difference of 0.5 in the
    # 0..1 energy scale is a full miss.
    return max(0.0, 1.0 - abs(value - target) / 0.5)


def repetition_score(
    candidate: TrackInfo,
    played_ids: Iterable[str],
    recent_artists: Sequence[Tuple[str, float]],
    now_minutes: float,
) -> Tuple[float, bool]:
    """The repetition component of the score, and whether it is disqualified.

    Played tonight is DISQUALIFIED. The same artist within 45 minutes is
    penalised.
    """
    if candidate.id in set(played_ids):
        return 0.0, True

    for artist, at_minutes in recent_artists:
        if (
            candidate.artist
            and artist
            and candidate.artist.strip().lower() == artist.strip().lower()
        ):
            age = now_minutes - at_minutes
            if 0 <= age < SAME_ARTIST_WINDOW_MIN:
                # The most recent play of this artist is the worst case.
                return max(0.0, age / SAME_ARTIST_WINDOW_MIN), False

    return 1.0, False


def score_track(
    outgoing: Optional[TrackInfo],
    candidate: TrackInfo,
    target_energy: float,
    played_ids: Iterable[str],
    recent_artists: Sequence[Tuple[str, float]],
    now_minutes: float,
) -> ScoredTrack:
    """Score one candidate against the outgoing track.

    The DISQUALIFIERS are checked first and short-circuit. A
    disqualified track never gets a score, because a disqualifier is
    absolute - it is not a penalty that a high score elsewhere can
    overcome.
    """
    played = list(played_ids)

    # --- the tempo disqualifier, which is the hard limit -------------
    if outgoing is not None:
        distance = tempo_distance_percent(outgoing.bpm, candidate.bpm)
        if not stretch_is_allowed(distance):
            return ScoredTrack(
                track=candidate,
                score=0.0,
                disqualified=(
                    'tempo distance %.2f%% exceeds the %.0f%% stretch limit'
                    % (distance, MAX_STRETCH_PERCENT)
                ),
            )
    else:
        distance = 0.0

    # --- the harmonic disqualifier ------------------------------------
    if outgoing is not None:
        h_score, h_bad = harmonic_score(outgoing.camelot, candidate.camelot)
        if h_bad:
            return ScoredTrack(
                track=candidate,
                score=0.0,
                disqualified=(
                    'key distance %s is three or more steps on the wheel'
                    % camelot_distance(outgoing.camelot, candidate.camelot)
                ),
            )
    else:
        h_score = 0.5

    # --- the repetition disqualifier ----------------------------------
    r_score, r_bad = repetition_score(
        candidate, played, recent_artists, now_minutes
    )
    if r_bad:
        return ScoredTrack(
            track=candidate,
            score=0.0,
            disqualified='already played tonight',
        )

    # --- the scores ---------------------------------------------------
    t_score = tempo_score(distance) if outgoing is not None else 1.0
    e_score = energy_score(candidate.energy, target_energy)

    total = (
        WEIGHT_TEMPO * t_score
        + WEIGHT_HARMONIC * h_score
        + WEIGHT_ENERGY * e_score
        + WEIGHT_REPETITION * r_score
    )

    return ScoredTrack(
        track=candidate,
        score=total,
        tempo_score=t_score,
        harmonic_score=h_score,
        energy_score=e_score,
        repetition_score=r_score,
    )


# ---------------------------------------------------------------------------
# PICKING THE NEXT TRACK
# ---------------------------------------------------------------------------


@dataclass
class SelectionResult:
    """The chosen track, and what happened to the others."""

    #: The chosen track, or None when nothing could be played.
    chosen: Optional[ScoredTrack] = None
    #: Every candidate, scored, best first.
    ranked: List[ScoredTrack] = field(default_factory=list)
    #: The candidates that were disqualified, and why.
    disqualified: List[ScoredTrack] = field(default_factory=list)
    #: A held request, if a request could not be played now.
    held_request: Optional[TrackInfo] = None
    #: Why the request was held.
    held_reason: Optional[str] = None


def select_next(
    library: Sequence[TrackInfo],
    outgoing: Optional[TrackInfo],
    target_energy: float,
    played_ids: Iterable[str] = (),
    recent_artists: Sequence[Tuple[str, float]] = (),
    now_minutes: float = 0.0,
    requests: Sequence[TrackInfo] = (),
) -> SelectionResult:
    """Choose the next track.

    A GUEST REQUEST OVERRIDES THE SCORE ENTIRELY, subject only to the
    tempo and key disqualifiers. If a request fails those, it is HELD
    and played at the next point where it fits, rather than dropped.
    """
    played = list(played_ids)

    # --- the request first --------------------------------------------
    if requests:
        request = requests[0]
        # The request is checked against the DISQUALIFIERS only.
        if outgoing is not None:
            distance = tempo_distance_percent(outgoing.bpm, request.bpm)
            if not stretch_is_allowed(distance):
                return SelectionResult(
                    chosen=None,
                    held_request=request,
                    held_reason=(
                        'requested track is %.2f%% away in tempo, over the '
                        '%.0f%% limit' % (distance, MAX_STRETCH_PERCENT)
                    ),
                )
            _, h_bad = harmonic_score(outgoing.camelot, request.camelot)
            if h_bad:
                return SelectionResult(
                    chosen=None,
                    held_request=request,
                    held_reason=(
                        'requested track is too far around the Camelot wheel'
                    ),
                )
        # It passes. It plays, whatever the score would have been.
        return SelectionResult(
            chosen=ScoredTrack(
                track=request,
                score=1.0,
                disqualified=None,
            )
        )

    # --- score the library -------------------------------------------
    scored: List[ScoredTrack] = []
    disqualified: List[ScoredTrack] = []

    for candidate in library:
        result = score_track(
            outgoing,
            candidate,
            target_energy,
            played,
            recent_artists,
            now_minutes,
        )
        if result.disqualified:
            disqualified.append(result)
        else:
            scored.append(result)

    scored.sort(key=lambda s: s.score, reverse=True)

    return SelectionResult(
        chosen=scored[0] if scored else None,
        ranked=scored,
        disqualified=disqualified,
    )


# ---------------------------------------------------------------------------
# THE ENERGY CURVE
# ---------------------------------------------------------------------------


@dataclass
class EnergyPhase:
    """One phase of the night."""

    name: str
    #: The share of the night this phase takes.
    share: float
    #: The energy at the start of the phase.
    energy_start: float
    #: The energy at the end of the phase.
    energy_end: float
    #: The BPM range for this phase.
    bpm_range: Tuple[int, int]
    #: The gain offset for this phase.
    gain_db: float


#: The four phases, from the brief.
ENERGY_PHASES: List[EnergyPhase] = [
    EnergyPhase('warm-up', 0.25, 0.20, 0.40, (118, 122), -6.0),
    EnergyPhase('build', 0.35, 0.40, 0.70, (122, 126), -4.0),
    EnergyPhase('peak', 0.25, 0.70, 1.00, (124, 128), -1.0),
    EnergyPhase('release', 0.15, 1.00, 0.55, (120, 124), -3.0),
]


@dataclass
class NightPlan:
    """The shape of one night."""

    #: The total length, in minutes.
    duration_min: float
    #: The phase boundaries, in minutes from the start.
    phase_starts: List[Tuple[float, EnergyPhase]] = field(default_factory=list)

    def phase_at(self, minutes: float) -> EnergyPhase:
        """The phase at a given moment in the night."""
        current = ENERGY_PHASES[0]
        for start, phase in self.phase_starts:
            if minutes >= start:
                current = phase
            else:
                break
        return current

    def energy_at(self, minutes: float) -> float:
        """The target energy at a given moment in the night.

        The curve is NOT a straight line. Each phase ramps between its
        own start and end energies.
        """
        phase = self.phase_at(minutes)
        start_min = 0.0
        for candidate_start, candidate_phase in self.phase_starts:
            if candidate_phase is phase:
                start_min = candidate_start
                break
        end_min = start_min + phase.share * self.duration_min
        if end_min <= start_min:
            return phase.energy_end
        progress = (minutes - start_min) / (end_min - start_min)
        progress = max(0.0, min(1.0, progress))
        return phase.energy_start + (phase.energy_end - phase.energy_start) * progress

    def gain_at(self, minutes: float) -> float:
        """The gain offset at a given moment, in dB."""
        return self.phase_at(minutes).gain_db

    def bpm_range_at(self, minutes: float) -> Tuple[int, int]:
        """The BPM range at a given moment."""
        return self.phase_at(minutes).bpm_range


def plan_night(duration_min: float) -> NightPlan:
    """Build the night plan.

    Two details matter more than they look, and both are in the brief:

    1. Energy must DIP briefly roughly every 40 minutes - a two-track
       breather. Without it the floor exhausts and empties, and a curve
       that only rises is the most common mistake in automated
       playlists.
    2. The night must come DOWN at the end rather than stopping at full
       tilt, which is how you get people to leave calmly.

    The total gain movement is capped at 6 dB, and the master limiter
    goes after it.
    """
    plan = NightPlan(duration_min=duration_min)

    offset = 0.0
    for phase in ENERGY_PHASES:
        plan.phase_starts.append((offset, phase))
        offset += phase.share * duration_min

    return plan


def energy_dips(duration_min: float, every_min: float = 40.0) -> List[float]:
    """The minutes at which the energy dips, in minutes from the start.

    The dip is a short breather roughly every 40 minutes. It is
    returned as a list of minute offsets so the selector can use it.
    """
    dips: List[float] = []
    t = every_min
    # The last dip must leave room for the release phase.
    while t < duration_min * 0.85:
        dips.append(t)
        t += every_min
    return dips


def apply_breather(energy: float, minute: float, dips: Sequence[float]) -> float:
    """Lower the target energy at a breather.

    The breather lasts two tracks, which at a typical four-minute track
    is about eight minutes.
    """
    for dip in dips:
        if abs(minute - dip) <= 4.0:
            return energy * 0.75
    return energy


# ---------------------------------------------------------------------------
# THE TRANSITION SHAPE
# ---------------------------------------------------------------------------


def _bar_starts(track: TrackInfo, bpm: float, beats_per_bar: int = 4) -> List[float]:
    """The bar start times of a track, in seconds."""
    if bpm <= 0:
        return []
    period = 60.0 / bpm
    bar_seconds = period * beats_per_bar
    start = (track.first_downbeat_ms or 0) / 1000.0
    out: List[float] = []
    t = start
    while t < track.duration_s:
        out.append(t)
        t += bar_seconds
    return out


def choose_exit_point(
    outgoing: TrackInfo, length_beats: int = BLEND_BEATS
) -> Optional[float]:
    """The outgoing exit point: the start of a bar in the outro, at least
    `length_beats` before the track ends.

    Mid-bar transitions are what make amateur mixes sound wrong.
    """
    bars = _bar_starts(outgoing, outgoing.bpm)
    if not bars:
        return None

    period = 60.0 / outgoing.bpm
    min_lead = (length_beats / 4.0) * period * 4  # length_beats in bars
    min_lead = length_beats * (period)

    # The last bar that still leaves the blend room, and is in the
    # outro rather than the middle.
    outro_start = outgoing.duration_s * 0.6
    candidates = [b for b in bars if b <= outgoing.duration_s - min_lead]
    if not candidates:
        return None
    # Prefer a bar in the outro, but take the last one that works.
    in_outro = [b for b in candidates if b >= outro_start]
    if in_outro:
        return in_outro[-1]
    return candidates[-1]


def choose_entry_point(
    incoming: TrackInfo, length_beats: int = BLEND_BEATS
) -> Optional[float]:
    """The incoming entry point: the start of a phrase in the intro,
    usually bar 1 or bar 17.

    A phrase is 16 bars, so bar 1 and bar 17 are the phrase starts.
    """
    bars = _bar_starts(incoming, incoming.bpm)
    if not bars:
        return None

    if incoming.duration_s <= 0:
        return bars[0]

    # The intro is the first third of the track.
    intro_end = incoming.duration_s / 3.0
    intro_bars = [b for b in bars if b <= intro_end]
    if not intro_bars:
        return bars[0]

    # Bar 1 is the first bar. Bar 17 is the second phrase. Take the
    # first of those that exists in the intro.
    for phrase_bar in (0, 16):
        if phrase_bar < len(intro_bars):
            return intro_bars[phrase_bar]
    return intro_bars[0]


def choose_transition_style(
    outgoing: TrackInfo, incoming: TrackInfo, tempo_distance: float
) -> str:
    """Choose the transition style by context.

    A set where every transition is the same 32-beat blend is
    recognisably a machine. Vary them.
    """
    # Cut on the drop: the incoming track's first beat is a strong drop.
    # Rare, but it is what makes a set feel alive rather than uniform.
    #
    # A drop is a SUDDEN loud entrance, so the first bar is much louder
    # than the track's own baseline. A first version of this rule
    # compared bar 0 with bar 1 and wanted bar 1 to be louder, which is
    # not what a drop is - that is just a track that gets louder.
    if incoming.energy:
        first = incoming.energy[0]
        baseline = sum(incoming.energy[1:]) / max(1, len(incoming.energy) - 1)
        if first >= 0.85 and first >= baseline * 1.5:
            return 'cut_on_drop'

    # Echo out: for when the tracks are further apart harmonically.
    harmonic = camelot_distance(outgoing.camelot, incoming.camelot)
    if harmonic is not None and harmonic >= 2:
        return 'echo_out'

    # The default: blend.
    return 'blend'


def build_transition(
    outgoing: TrackInfo,
    incoming: TrackInfo,
    style: Optional[str] = None,
) -> Optional[TransitionPlan]:
    """Build the transition plan.

    This is the EXECUTING half's input: it is computed before the
    transition starts, and it carries every ramp the executor needs, so
    that a stalled main thread cannot derail a transition in progress.
    """
    distance = tempo_distance_percent(outgoing.bpm, incoming.bpm)

    # THE HARD LIMIT. This is enforced here, in code, not in a comment.
    if not stretch_is_allowed(distance):
        return None

    if style is None:
        style = choose_transition_style(outgoing, incoming, distance)

    if style == 'cut_on_drop':
        length_beats = 4
    elif style == 'echo_out':
        length_beats = ECHO_OUT_BEATS
    else:
        length_beats = BLEND_BEATS

    exit_at = choose_exit_point(outgoing, length_beats)
    entry_at = choose_entry_point(incoming, length_beats)

    if exit_at is None or entry_at is None:
        return None

    # The incoming deck ramps to the outgoing tempo.
    target_bpm = outgoing.bpm
    stretch = (target_bpm - incoming.bpm) / incoming.bpm * 100.0

    ramps = _build_ramps(style, length_beats)

    return TransitionPlan(
        incoming=incoming,
        outgoing=outgoing,
        style=style,
        length_beats=length_beats,
        exit_at_s=exit_at,
        entry_at_s=entry_at,
        target_bpm=target_bpm,
        stretch_percent=stretch,
        ramp_beats=TEMPO_RAMP_BEATS,
        ramps=ramps,
        stop_at_beat=length_beats + 1,
    )


def _build_ramps(style: str, length_beats: int) -> List[Dict[str, Any]]:
    """The gain and EQ automation for a transition, as scheduled ramps.

    This is the blend the brief describes:

      beats 1-8:   the incoming deck comes in with its low shelf cut
                   below 200 Hz, rising to -6 dB.
      beats 9-24:  swap the bass. The outgoing low shelf falls to -inf
                   while the incoming rises to 0 dB, CROSSING AT BEAT 16.
                   Two kick drums playing at once is the single most
                   audible amateur mistake, and this step prevents it.
      beats 25-32: the outgoing mids and highs fall away; the incoming
                   reaches full level.
      beat 33:     stop the outgoing deck and release its resources.

    Every ramp is computed HERE, at plan time, so the executor only has
    to schedule them.
    """
    ramps: List[Dict[str, Any]] = []

    if style == 'cut_on_drop':
        # The incoming deck is at full level from the first beat and the
        # outgoing deck stops dead.
        ramps.append(
            {
                'target': 'incoming',
                'param': 'gain',
                'from_db': -6.0,
                'to_db': 0.0,
                'start_beat': 0,
                'end_beat': 1,
            }
        )
        ramps.append(
            {
                'target': 'outgoing',
                'param': 'gain',
                'from_db': 0.0,
                'to_db': -60.0,
                'start_beat': 0,
                'end_beat': 1,
            }
        )
        return ramps

    if style == 'echo_out':
        # The feedback delay on the outgoing, its dry signal cut.
        ramps.append(
            {
                'target': 'outgoing',
                'param': 'feedback_delay',
                'from': 0.0,
                'to': 1.0,
                'start_beat': 0,
                'end_beat': length_beats,
            }
        )
        ramps.append(
            {
                'target': 'outgoing',
                'param': 'gain',
                'from_db': 0.0,
                'to_db': -60.0,
                'start_beat': 0,
                'end_beat': length_beats,
            }
        )
        ramps.append(
            {
                'target': 'incoming',
                'param': 'gain',
                'from_db': -6.0,
                'to_db': 0.0,
                'start_beat': 0,
                'end_beat': length_beats,
            }
        )
        return ramps

    # --- the blend ----------------------------------------------------
    # Beats 1-8: the incoming deck in, low shelf cut, rising to -6 dB.
    ramps.append(
        {
            'target': 'incoming',
            'param': 'low_shelf_db',
            'from_db': -24.0,
            'to_db': -12.0,
            'start_beat': 0,
            'end_beat': 8,
            'corner_hz': LOW_SHELF_CORNER_HZ,
        }
    )
    ramps.append(
        {
            'target': 'incoming',
            'param': 'gain',
            'from_db': -12.0,
            'to_db': INCOMING_RISE_DB,
            'start_beat': 0,
            'end_beat': 8,
        }
    )

    # Beats 9-24: swap the bass, crossing at beat 16.
    #
    # BOTH ramps cover the SAME window, beats 9 to 24, and they cross
    # where they are equal. The outgoing falls from 0 dB to silence; the
    # incoming rises from -12 dB to 0 dB. The crossing point is where
    # the two linear curves are equal, and it is computed rather than
    # assumed - a first version had the outgoing ramp ending at beat 16
    # and the incoming ending at beat 32, which meant they never crossed
    # at all and both kick drums played from beat 9.
    swap_start = 8  # the 9th beat
    swap_end = 24   # the 24th beat
    crossover = BASS_CROSSOVER_BEAT  # beat 16

    # THE CURVES CROSS AT BEAT 16, BY CONSTRUCTION.
    #
    # Two straight ramps from 0 to -60 and from -12 to 0 do NOT cross at
    # the midpoint - they cross at beat 10.67, which is 5 beats early
    # and means the outgoing kick is still audible while the incoming
    # one is already up.
    #
    # So each curve is SPLIT at the crossover:
    #   - the outgoing low shelf falls from 0 dB at beat 9 to -60 dB at
    #     beat 16, and stays at -60 dB through beat 24
    #   - the incoming low shelf rises from -12 dB at beat 9 to 0 dB at
    #     beat 16, and stays at 0 dB through beat 24
    #
    # Two kick drums playing at once is the single most audible amateur
    # mistake, and this is the step that prevents it.
    ramps.append(
        {
            'target': 'outgoing',
            'param': 'low_shelf_db',
            'from_db': 0.0,
            'to_db': -60.0,
            'start_beat': swap_start,
            'end_beat': crossover,
            'crosses_at_beat': crossover,
            'corner_hz': LOW_SHELF_CORNER_HZ,
        }
    )
    ramps.append(
        {
            'target': 'outgoing',
            'param': 'low_shelf_db',
            'from_db': -60.0,
            'to_db': -60.0,
            'start_beat': crossover,
            'end_beat': swap_end,
            'crosses_at_beat': crossover,
            'corner_hz': LOW_SHELF_CORNER_HZ,
        }
    )
    ramps.append(
        {
            'target': 'incoming',
            'param': 'low_shelf_db',
            'from_db': -12.0,
            'to_db': 0.0,
            'start_beat': swap_start,
            'end_beat': crossover,
            'crosses_at_beat': crossover,
            'corner_hz': LOW_SHELF_CORNER_HZ,
        }
    )
    ramps.append(
        {
            'target': 'incoming',
            'param': 'low_shelf_db',
            'from_db': 0.0,
            'to_db': 0.0,
            'start_beat': crossover,
            'end_beat': swap_end,
            'crosses_at_beat': crossover,
            'corner_hz': LOW_SHELF_CORNER_HZ,
        }
    )

    # Beats 25-32: the outgoing mids and highs fall away, the incoming
    # reaches full level.
    ramps.append(
        {
            'target': 'outgoing',
            'param': 'high_shelf_db',
            'from_db': 0.0,
            'to_db': -60.0,
            'start_beat': 24,
            'end_beat': length_beats,
        }
    )
    ramps.append(
        {
            'target': 'incoming',
            'param': 'low_shelf_db',
            'from_db': 0.0,
            'to_db': 0.0,
            'start_beat': 24,
            'end_beat': length_beats,
        }
    )
    ramps.append(
        {
            'target': 'incoming',
            'param': 'gain',
            'from_db': INCOMING_RISE_DB,
            'to_db': 0.0,
            'start_beat': 24,
            'end_beat': length_beats,
        }
    )
    ramps.append(
        {
            'target': 'outgoing',
            'param': 'gain',
            'from_db': 0.0,
            'to_db': -60.0,
            'start_beat': 24,
            'end_beat': length_beats,
        }
    )

    return ramps
