"""
THE NORMALISED TRACK TABLE.

ONE schema for every dataset, and "null" is load-bearing.

    track_id            a stable id for this track in this dataset
    source_dataset      which dataset it came from
    path                the absolute path to the audio
    duration_s          the audio's duration
    sample_rate         the audio's sample rate
    truth_bpm           the annotated tempo, or None
    truth_key           the annotated key, or None
    truth_downbeat_s    the annotated first downbeat, or None
    truth_beats         the annotated beat positions, or None
    category            the musical category

WHY "None" IS LOAD-BEARING
-------------------------
A key dataset carries NO downbeat truth. A track whose
truth_downbeat_s is None must be EXCLUDED from the downbeat phase
scoring entirely - not scored as passing, not scored at all. If a
dataset's silence on downbeats were treated as a pass, the phase
numbers would be a fiction.

The distinction that matters:
    truth_downbeat_s = None   ->  this track is not a downbeat test
    truth_downbeat_s = 0.0    ->  this track's downbeat is at zero

The first says "we do not know". The second says "we know, and it is
at zero". They are not the same, and a harness that conflates them
reports a number it did not measure.

THE BEATPORT EXCERPT PROBLEM
-----------------------------
The Beatport-derived datasets are TWO-MINUTE PREVIEWS CUT FROM
MID-TRACK. The metadata records the preview's offset in the full track
(preview.mp3.offset.start). So:
  - the "first downbeat" of a preview is a MID-TRACK BAR LINE, not the
    song's first downbeat
  - it is a valid downbeat for measuring PHASE, because the bar
    structure inside the preview is intact
  - it is NOT valid for claiming anything about the song's musical
    structure

The offset is recorded in the table so nothing downstream mistakes a
preview for a song.
"""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional

#: THE TEMPO CONVENTION, PER DATASET.
#:
#: The brief warns: "Tempo annotation conventions differ between
#: datasets on half and double time. Handle it explicitly and say how."
#:
#: And they do differ, and the difference is large:
#:
#:   the annotated tempos inside 85-155:
#:     beatport_edm_key      738 of 774   (95.3%)
#:     giantsteps_plus_edm_key 507 of 527  (96.2%)
#:     giantsteps_tempo       457 of 664  (68.8%)
#:
#: The GiantSteps TEMPO set annotates the RAW tempo, with values from
#: 53 to 200. The two Beatport-derived sets annotate the tempo in the
#: 85-155 range that a DJ would tap.
#:
#: So a GiantSteps Tempo annotation of 175 means the track moves at
#: 175 BPM, and a detector that reports 87.5 is hearing the
#: HALF-TIME of it - which is what the audio sounds like, because
#: that is how the track is mixed.
#:
#: The convention is handled EXPLICITLY: the truth is normalised to
#: the 85-155 range by halving or doubling, and which way it moved is
#: recorded so it can be reported. Nothing is hidden.
TEMPO_CONVENTION = {
    # The Beatport-derived sets: already in the 85-155 range.
    'beatport_edm_key': 'clamped_85_155',
    'giantsteps_plus_edm_key': 'clamped_85_155',
    # The GiantSteps tempo set: the raw tempo, any value.
    'giantsteps_tempo': 'raw',
    # The candombe set: derived from the annotated beat intervals, so
    # it is the felt tempo.
    'candombe': 'felt',
}


def normalise_tempo(bpm: Optional[float], dataset: str):
    """The truth tempo in the 85-155 range, and how it got there.

    Returns (normalised_bpm, what_was_done). The second value is one
    of 'none', 'halved', 'doubled' or 'not_comparable'.

    For the datasets that already annotate in 85-155, this is a no-op
    - and that is checked, because 3.8% of the Beatport-derived
    annotations are outside the range and those are a separate
    question.
    """
    if bpm is None:
        return None, 'not_comparable'

    convention = TEMPO_CONVENTION.get(dataset, 'clamped_85_155')

    if convention == 'felt':
        # The felt tempo is what it is; it is not clamped.
        return bpm, 'none'

    if 85.0 <= bpm <= 155.0:
        return bpm, 'none'

    # The raw convention, and the clamped ones that land outside.
    if bpm < 85.0 and bpm * 2.0 <= 155.0:
        return bpm * 2.0, 'doubled'
    if bpm > 155.0 and bpm / 2.0 >= 85.0:
        return bpm / 2.0, 'halved'
    return bpm, 'none'


#: The categories the brief's gate uses.
CATEGORY_FOUR_ON_THE_FLOOR = 'four_on_the_floor'
CATEGORY_AFRO_LIVE_PERCUSSION = 'afro_live_percussion'
CATEGORY_SWING = 'swing'
CATEGORY_AMBIENT_INTRO = 'ambient_intro'
CATEGORY_HALF_DOUBLE_TIME = 'half_double_time'
CATEGORY_VARIABLE_TEMPO = 'variable_tempo'
CATEGORY_UNKNOWN = 'unknown'

ALL_CATEGORIES = [
    CATEGORY_FOUR_ON_THE_FLOOR,
    CATEGORY_AFRO_LIVE_PERCUSSION,
    CATEGORY_SWING,
    CATEGORY_AMBIENT_INTRO,
    CATEGORY_HALF_DOUBLE_TIME,
    CATEGORY_VARIABLE_TEMPO,
    CATEGORY_UNKNOWN,
]


@dataclass
class Track:
    """One track in the normalised table."""

    track_id: str
    source_dataset: str
    path: str
    duration_s: Optional[float] = None
    sample_rate: Optional[int] = None
    truth_bpm: Optional[float] = None
    truth_key: Optional[str] = None
    truth_downbeat_s: Optional[float] = None
    truth_beats: Optional[List[float]] = None
    category: str = CATEGORY_UNKNOWN
    #: Extra facts about the track, kept so nothing is lost.
    extra: Dict[str, Any] = field(default_factory=dict)

    def to_row(self) -> Dict[str, Any]:
        return asdict(self)

    @property
    def has_downbeat_truth(self) -> bool:
        return self.truth_downbeat_s is not None

    @property
    def has_bpm_truth(self) -> bool:
        return self.truth_bpm is not None

    @property
    def has_key_truth(self) -> bool:
        return self.truth_key is not None

    def __repr__(self) -> str:
        bits = [self.track_id, self.source_dataset]
        if self.truth_bpm is not None:
            bits.append('bpm=%.2f' % self.truth_bpm)
        else:
            bits.append('bpm=None')
        if self.truth_downbeat_s is not None:
            bits.append('downbeat=%.4f' % self.truth_downbeat_s)
        else:
            bits.append('downbeat=None')
        if self.truth_key is not None:
            bits.append('key=%s' % self.truth_key)
        else:
            bits.append('key=None')
        return 'Track(%s)' % ' '.join(bits)


def write_table(tracks: List[Track], path: str) -> str:
    """Write the table as JSON, one entry per track."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as handle:
        json.dump([t.to_row() for t in tracks], handle, indent=1)
    return path


def read_table(path: str) -> List[Track]:
    """Read the table back."""
    with open(path, encoding='utf-8') as handle:
        rows = json.load(handle)
    tracks = []
    for row in rows:
        tracks.append(
            Track(
                track_id=row['track_id'],
                source_dataset=row['source_dataset'],
                path=row['path'],
                duration_s=row.get('duration_s'),
                sample_rate=row.get('sample_rate'),
                truth_bpm=row.get('truth_bpm'),
                truth_key=row.get('truth_key'),
                truth_downbeat_s=row.get('truth_downbeat_s'),
                truth_beats=row.get('truth_beats'),
                category=row.get('category', CATEGORY_UNKNOWN),
                extra=row.get('extra', {}),
            )
        )
    return tracks


def summarise(tracks: List[Track]) -> str:
    """A count of what the table actually holds, per criterion."""
    lines = []
    total = len(tracks)
    lines.append('  tracks in the table            : %d' % total)

    bpm = [t for t in tracks if t.has_bpm_truth]
    key = [t for t in tracks if t.has_key_truth]
    down = [t for t in tracks if t.has_downbeat_truth]
    beats = [t for t in tracks if t.truth_beats]

    lines.append('  with a BPM truth               : %d' % len(bpm))
    lines.append('  with a KEY truth               : %d' % len(key))
    lines.append('  with a DOWNBEAT truth          : %d' % len(down))
    lines.append('  with BEAT positions            : %d' % len(beats))
    lines.append('')

    lines.append('  BY DATASET')
    datasets = {}
    for track in tracks:
        datasets.setdefault(track.source_dataset, []).append(track)
    for name in sorted(datasets):
        group = datasets[name]
        lines.append('    %-28s %4d tracks   bpm %4d   key %4d   downbeat %4d'
                     % (name, len(group),
                        sum(1 for t in group if t.has_bpm_truth),
                        sum(1 for t in group if t.has_key_truth),
                        sum(1 for t in group if t.has_downbeat_truth)))
    lines.append('')

    lines.append('  BY CATEGORY')
    categories = {}
    for track in tracks:
        categories.setdefault(track.category, []).append(track)
    for name in ALL_CATEGORIES:
        group = categories.get(name, [])
        if not group:
            continue
        lines.append('    %-28s %4d tracks   bpm %4d   key %4d   downbeat %4d'
                     % (name, len(group),
                        sum(1 for t in group if t.has_bpm_truth),
                        sum(1 for t in group if t.has_key_truth),
                        sum(1 for t in group if t.has_downbeat_truth)))
    return '\n'.join(lines)
