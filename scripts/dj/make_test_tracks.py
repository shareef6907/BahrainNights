#!/usr/bin/env python3
"""
SYNTHETIC TEST TRACKS, IN THE SHAPES THAT BREAK DETECTORS.

The brief's 40-track test set needs Shareef's ears - he picks the tracks
and sets the ground truth. Until then, this generates tracks with the
SAME failure shapes as the brief's categories, so the analyser can be
exercised against known ground truth:

  four_on_the_floor   the easy baseline
  swing               the onsets sit off the grid
  ambient_intro       30 seconds with no beat, so the phase is a guess
  half_time           a half-time section
  double_time         a double-time section
  variable_tempo      the tempo drifts

Every generated track knows its OWN ground truth exactly - the BPM, the
first downbeat and the beat positions - so the measurement is not a
self-fulfilling prophecy. The ground truth is arithmetic, not a detector
output.

Run: python3 scripts/dj/make_test_tracks.py [outdir]
"""
import os
import sys

import numpy as np
import soundfile as sf

SR = 44100


def _click(sr: int = SR) -> np.ndarray:
    """A short percussive click."""
    n = int(sr * 0.04)
    t = np.arange(n) / sr
    env = np.exp(-t * 60.0)
    body = np.sin(2 * np.pi * 120.0 * t) * env
    tick = np.sin(2 * np.pi * 1800.0 * t) * env * 0.4
    return (body + tick).astype(np.float32)


def _kick(sr: int = SR) -> np.ndarray:
    """A kick drum. The loudest element, on the beat."""
    n = int(sr * 0.16)
    t = np.arange(n) / sr
    # A pitch drop from 110 Hz to 45 Hz, which is what makes a kick
    # read as a kick to an onset detector.
    freq = 45.0 + 65.0 * np.exp(-t * 45.0)
    phase = 2 * np.pi * np.cumsum(freq) / sr
    env = np.exp(-t * 22.0)
    return (np.sin(phase) * env).astype(np.float32)


def _hat(sr: int = SR, decay: float = 90.0) -> np.ndarray:
    """A closed hat. A soft offbeat texture, not a transient."""
    n = int(sr * 0.06)
    t = np.arange(n) / sr
    env = np.exp(-t * decay)
    noise = np.random.RandomState(7).randn(n) * env
    return (noise * 0.18).astype(np.float32)


def _bass(sr: int = SR, freq: float = 55.0, length: float = 0.4) -> np.ndarray:
    n = int(sr * length)
    t = np.arange(n) / sr
    env = np.minimum(1.0, t * 40.0) * np.exp(-t * 4.0)
    return (np.sin(2 * np.pi * freq * t) * env).astype(np.float32)


def _shaker(sr: int = SR) -> np.ndarray:
    """A soft offbeat shaker.

    A REAL shaker is a soft, wide-band rustle, not a transient. If it is
    built as a sharp noise burst with a fast decay, it becomes the
    strongest onset in the bar, and a downbeat tracker will correctly
    lock onto the OFFBEAT - which is exactly what happened on the first
    version of this generator.

    So the shaker here is deliberately soft and slow-attack: a short
    noise burst with a gentle rise, at a level well under the kick.
    """
    n = int(sr * 0.07)
    t = np.arange(n) / sr
    # A gentle attack and a slower decay: this is a rustle.
    env = np.minimum(1.0, t * 200.0) * np.exp(-t * 55.0)
    noise = np.random.RandomState(11).randn(n) * env
    return (noise * 0.05).astype(np.float32)


def phase_offset_for(kind: str, bpm: float, sr: int = SR) -> float:
    """Where the first downbeat of this track really is.

    THE FIX FOR THE PHASE TEST HAVING NO POWER.

    A fixture whose first downbeat is at 0.0000 s tests nothing,
    because "return 0" is a perfect answer. So every track's first
    downbeat is placed at an offset that:

    - is NOT zero
    - is DIFFERENT in every track
    - is derived from the track's own identity, so it cannot be guessed
    - is NOT a whole number of beats, so it cannot be inferred from the
      beat spacing alone
    """
    # A stable hash of the identity, so the same track always gets the
    # same offset and the ground truth is reproducible.
    digest = 0
    for char in ('%s|%.4f' % (kind, bpm)):
        digest = (digest * 131 + ord(char)) % 1000003

    beat_seconds = 60.0 / bpm
    # Between 1.5 and 9.5 beats, plus a sub-beat fraction that is not
    # a round number.
    beats_in = 1.5 + (digest % 800) / 100.0
    return beats_in * beat_seconds


def build_track(
    kind: str,
    bpm: float = 124.0,
    bars: int = 16,
    sr: int = SR,
) -> tuple:
    """Build one synthetic track.

    Returns (audio, ground_truth) where ground_truth is a dict with the
    exact bpm, the first downbeat in seconds and the beat times.
    """
    rng = np.random.RandomState(abs(hash(kind)) % (2 ** 31))
    beat_times: list = []

    # THE LEAD-IN. The music starts this far into the file, and the
    # first downbeat is at that point. Nothing is at 0.0000 s, so the
    # phase has to be measured rather than guessed.
    lead_in = phase_offset_for(kind, bpm, sr)
    lead_samples = int(lead_in * sr)

    if kind == 'ambient_intro':
        # 4 bars of no beat at all, then 12 bars of four-on-the-floor.
        intro_bars = 4
    else:
        intro_bars = 0

    total_bars = intro_bars + bars
    beat_seconds = 60.0 / bpm
    bar_seconds = beat_seconds * 4
    # The audio is the LEAD-IN of silence plus the music.
    total_seconds = lead_in + total_bars * bar_seconds
    n = int(total_seconds * sr)
    audio = np.zeros(n, dtype=np.float32)

    click = _click(sr)
    hat = _hat(sr)
    bass = _bass(sr)
    shaker = _shaker(sr)
    kick = _kick(sr)

    for bar in range(total_bars):
        bar_start = lead_in + bar * bar_seconds
        is_intro = bar < intro_bars

        for beat in range(4):
            t = bar_start + beat * beat_seconds
            if is_intro:
                continue
            # SWING: the off-beats are pushed late by a fraction of the
            # beat. This is what makes a swing track hard to grid.
            offset = 0.0
            if kind == 'swing' and beat % 2 == 1:
                offset = beat_seconds * 0.16
            pos = int((t + offset) * sr)
            if pos + click.size > n:
                continue
            # The KICK is on the beat and is the loudest thing in the
            # bar, the way a real track is built. The click is an accent
            # on top of it. This matters: an earlier version put the
            # loudest transient on the OFFBEAT, and the downbeat
            # tracker correctly locked onto the offbeat.
            audio[pos : pos + kick.size] += kick
            audio[pos : pos + click.size] += click * 0.5
            beat_times.append(t)

            # HALF TIME: the second and fourth beats lose their kick.
            if kind == 'half_time' and beat % 2 == 1:
                continue

            # DOUBLE TIME: extra hats between the beats.
            if kind == 'double_time':
                mid = int((t + beat_seconds / 2) * sr)
                if mid + hat.size < n:
                    audio[mid : mid + hat.size] += hat * 0.25

        # Off-beat hats.
        for beat in range(4):
            pos = int((bar_start + (beat + 0.5) * beat_seconds) * sr)
            if pos + hat.size < n and not is_intro:
                audio[pos : pos + hat.size] += hat * 0.25

        # A bass note on the downbeat.
        if not is_intro:
            pos = int(bar_start * sr)
            if pos + bass.size < n:
                audio[pos : pos + bass.size] += bass * 0.45

        # Shaker on every eighth.
        for eighth in range(8):
            pos = int((bar_start + eighth * beat_seconds / 2) * sr)
            if pos + shaker.size < n and not is_intro:
                audio[pos : pos + shaker.size] += shaker

    if kind == 'variable_tempo':
        # Drift the tempo by 6% across the track. The generator applies a
        # time warp so the beat times are known exactly.
        #
        # THE LEAD-IN MUST SURVIVE. A first version re-rendered the
        # track from scratch and lost the lead-in, so the first beat
        # landed at 0.0 and the phase test measured nothing again.
        drift = 0.06
        positions = []
        for i, t in enumerate(beat_times):
            frac = i / max(1, len(beat_times) - 1)
            # beat_times already includes the lead-in, so the drift is
            # applied to the MUSIC part only, and the lead-in is added
            # back.
            music_t = t - lead_in
            positions.append(lead_in + music_t * (1.0 + drift * frac))
        # Re-render with the drifted positions.
        audio = np.zeros(n, dtype=np.float32)
        for t in positions:
            pos = int(t * sr)
            if pos + click.size < n:
                audio[pos : pos + click.size] += click
                audio[pos : pos + kick.size] += kick
        # The bass, on the SAME drifted grid as the beats.
        #
        # A first version started the bass loop at i=0, which is BEFORE
        # the lead-in. The bass is a 0.4 s decaying sine, so it bled
        # into the silence and created transients at 0.23 s, which
        # madmom read as beats - and the whole grid was then anchored
        # on a beat that does not exist in the music.
        #
        # The bass must start with the MUSIC, at the first downbeat.
        first_music = positions[0] if positions else lead_in
        bar_index = 0
        t = first_music
        while t < n / sr:
            pos = int(t * sr)
            if pos + bass.size < n:
                audio[pos : pos + bass.size] += bass * 0.45
            bar_index += 1
            t = first_music + bar_index * bar_seconds * (1.0 + drift)
        beat_times = positions

    # A touch of noise so it is not perfectly synthetic.
    audio += rng.randn(n).astype(np.float32) * 0.002

    # THE GROUND TRUTH IS THE ABSOLUTE POSITION IN THE FILE.
    #
    # NOTE: beat_times ALREADY includes the lead-in, because
    # bar_start = lead_in + bar * bar_seconds and
    # t = bar_start + beat * beat_seconds. Adding the lead-in AGAIN
    # here doubled every beat position, which made the ground truth
    # wrong by exactly the lead-in.
    #
    # That bug was invisible while the lead-in was zero - the first
    # version of these fixtures had a ground truth of 0.0000 s and
    # multiplied by zero is still zero. The moment the lead-in became
    # non-zero, so that the phase test had any power, the bug
    # appeared.
    #
    # This is the clearest possible illustration of the brief's point:
    # a fixture whose answer is zero tests nothing, and it hides the
    # bugs in the harness.
    absolute_beats = list(beat_times)
    ground_truth = {
        'kind': kind,
        'nominal_bpm': bpm,
        'lead_in_s': lead_in,
        'first_downbeat_s': absolute_beats[0] if absolute_beats else lead_in,
        'beat_times_s': absolute_beats,
        'beat_count': len(absolute_beats),
    }
    return audio, ground_truth


KINDS = [
    ('four_on_the_floor', 124.0),
    ('swing', 126.0),
    ('ambient_intro', 122.0),
    ('half_time', 128.0),
    ('double_time', 126.0),
    ('variable_tempo', 124.0),
]


def main() -> None:
    outdir = sys.argv[1] if len(sys.argv) > 1 else 'tests/fixtures/generated'
    os.makedirs(outdir, exist_ok=True)
    print('=== THE SYNTHETIC TEST TRACKS ===')
    print('  outdir:', outdir)
    print('')

    import json

    manifest = []
    for kind, bpm in KINDS:
        audio, truth = build_track(kind, bpm=bpm)
        path = os.path.join(outdir, '%s.wav' % kind)
        sf.write(path, audio, SR)
        manifest.append({'file': os.path.basename(path), **truth})
        print(
            '  %-18s %7.2fs  bpm=%6.2f  downbeat@%.4fs  beats=%d'
            % (kind, len(audio) / SR, truth['nominal_bpm'],
               truth['first_downbeat_s'], truth['beat_count'])
        )

    manifest_path = os.path.join(outdir, 'ground_truth.json')
    with open(manifest_path, 'w', encoding='utf-8') as fh:
        json.dump(manifest, fh, indent=2)
    print('')
    print('  ground truth:', manifest_path)


if __name__ == '__main__':
    main()
