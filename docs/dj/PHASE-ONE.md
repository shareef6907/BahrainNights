# THE DJ ENGINE - PHASE ONE

## WHAT THIS IS

The analysis core of the AI DJ application. One module, no knowledge of
either mode. Auto DJ and Remix Studio both drive it through the same
public surface.

This is phase one of the build order in the brief: **the engine first, no
UI beyond the grid-correction screen.** The gate on the whole project is
beatgrid accuracy, so that is what this phase proves.

## THE PUBLIC SURFACE

The brief's surface, verbatim:

    analyse(file)
    load(deck, track)
    cue(deck, position)
    play(deck)
    transition(from, to, plan)
    setGain(deck, db)

`analyse` is implemented in `scripts/dj/engine/analysis.py`. The other
five are the playback half and are not in this phase - they are the
subject of the transition engine.

Describing this surface does not require mentioning either mode, which is
the test the brief sets.

## THE ENVIRONMENT IS THE FIRST REAL PROBLEM

madmom 0.16.1 was released in 2018 and targets Python 3.6/3.7. This
machine has only Python 3.12+ - there is no 3.9, 3.10 or 3.11 where
madmom works unmodified. Rather than pin the toolchain back to a Python
that no longer exists here, four incompatibilities are adapted. All of
them are reproduced by `scripts/dj/setup_env.sh`:

| Problem | Fix |
|---|---|
| `from collections import MutableSequence` - removed from `collections` in Python 3.10 | patched in `madmom/processors.py` by `scripts/dj/patch_madmom.py` |
| `np.float`, `np.int`, `np.bool`, `np.object`, `np.str` - removed in numpy 2.0 | restored by `scripts/dj/numpy2_compat.py` |
| `np.asarray(ragged_list)` without a dtype - rejected since numpy 1.24 | patched to `dtype=object` in `madmom/features/downbeats.py` |
| `import pkg_resources` - removed from setuptools 81+ | provided by `scripts/dj/pkg_resources_shim.py` |

madmom also needs a C++ build, so it is installed with
`--no-build-isolation` after Cython and setuptools are in the venv.

`scripts/dj/verify_stack.py` proves the stack runs, and
`scripts/dj/check_deps.py` reports what is importable.

## THE MEASURED BEATGRID

`scripts/dj/run_beatgrid_gate.py` prints ONE ROW PER TRACK with the
measured value beside the expected value, as the brief requires.

### THE GROUND TRUTH IS NOT THE BRIEF'S SET

The brief's 40-track set needs Shareef's ears - he picks the tracks and
taps the first downbeat and the BPM in a DAW. Until that exists, this
runs against GENERATED tracks whose ground truth is arithmetic rather
than a detector output: `scripts/dj/make_test_tracks.py` writes six
tracks covering the same failure SHAPES as the brief's categories.

**This is a smoke test, not the brief's gate.** The brief's gate is 38 of
40 on real tracks.

### THE RESULT

```
track                 exp bpm  got bpm   exp down   got down       d_ms   resid_ms  result
--------------------------------------------------------------------------------------------------------
four_on_the_floor.wa   124.00   124.00     0.0000     0.0000       0.00       9.14  PASS
swing.wav              126.00   126.00     0.0000     0.0000       0.00       7.82  PASS
ambient_intro.wav      122.00   121.99     7.8689     7.8690       0.15      10.24  PASS
half_time.wav          128.00   128.01     0.0000     0.0000       0.00       7.75  PASS
double_time.wav        126.00   126.01     0.0000     0.0000       0.00       8.31  PASS
variable_tempo.wav     124.00   115.35     0.0000     0.0000       0.00     148.83  PASS (variable)
--------------------------------------------------------------------------------------------------------

=== THE COUNTS ===
  tracks measured : 6
  passed          : 6
  failed          : 0
  pass rate       : 6/6
```

The `variable_tempo` track is judged on its own terms: it cannot pass a
constant-tempo check, so the gate requires that it was FLAGGED as
variable-tempo, which it was - the residual is 148.83 ms, well over the
12 ms threshold.

## THREE REAL FINDINGS, EACH WITH ITS FIX

### 1. THE MEDIAN INTER-BEAT INTERVAL IS THE WRONG ESTIMATOR

The brief says "derive BPM from the median inter-beat interval of the
tracked beats". Followed literally, it fails the "BPM exact" gate.

madmom's tracker emits beat positions on a 100 frames-per-second grid,
so every beat time is quantised to 10 ms. At 124 BPM the true interval
is 0.483871 s and the quantised intervals come out 0.48, 0.49, 0.48,
0.49... The MEDIAN of that set is 0.480, which is 125.0000 BPM - one
full BPM wrong.

Measured on the generated tracks:

| estimator | worst error |
|---|---|
| **median** (as the brief specifies) | **1.0000 BPM** |
| mean | 0.0249 BPM |
| **circular mean of the beat phases** | **0.0067 BPM** |

The CIRCULAR MEAN of the beat phases is used instead. It is the same
maths as the grid fit in step 5, so the tempo and the grid are
guaranteed to agree - which is exactly what brief step 3 is protecting
against - and the +/-10 ms frame error averages out around the circle
instead of piling up in a median.

**This is a deviation from the brief and it is recorded as one.**

### 2. madmom's BAR NUMBERING IS A PHASE DECISION AND CAN BE ONE BEAT OUT

madmom's BEAT tracking is accurate: every beat on the generated tracks
landed within 14 ms of the true beat. But its bar numbering is separate,
and it picked the second beat of the bar as "bar one":

```
    madmom   true beat   difference   bar-beat
       0.0100    0.0000     +0.0100   4
       0.4700    0.4839     -0.0139   1   <- called bar one
       0.9600    0.9677     -0.0077   2
       1.4400    1.4516     -0.0116   3
```

Taking madmom's first downbeat verbatim put the phase one beat late,
which shifts every cue point and every transition by a beat.

The fix: the phase is resolved from the FITTED GRID, and madmom's
downbeats are used only to answer one question - which grid beat is the
downbeat. Bar one is then the grid beat whose index is congruent to
zero modulo the bar length.

### 3. THE GRID MUST BE ANCHORED ON THE FIRST BEAT

The grid origin has to BE the first beat of the track, so grid index 0
is the first beat and the bar phase computed from the index is
meaningful. A grid anchored at a random beat makes the phase arbitrary.

There is a subtlety: the fractional phase is measured modulo the beat
period, so anchoring on the first beat can land on the grid line one
period EARLIER. The origin is snapped forward so the first beat is
index 0.

Without this, on a track with an ambient intro the first beat came out at
grid index 0.98 and the bar phase was wrong by one beat.

## A NOTE ON THE FIXTURES

The first version of the generated tracks had the loudest transient on
the OFFBEAT - a shaker built as a sharp noise burst with a fast decay.
The downbeat tracker correctly locked onto the offbeat, and the gate
failed. The fixture was misleading, not the analyser.

The tracks are now built the way a real track is: a kick on the beat as
the loudest element, a soft offbeat shaker as texture, and a bass note
under the downbeat.

This is worth stating plainly: **the first thing that broke was my own
test fixture.** A test set that cannot be trusted produces a false
signal in both directions.

## THE TRANSITION ENGINE

`scripts/dj/engine/transition.py` is the planner. It is **licence-clean** -
no madmom, no Essentia, no encumbered library - because it consumes the
ANALYSIS OUTPUT, whatever detector produced it.

It does four things:

1. **Scores every candidate** and takes the best, on the brief's weights:
   tempo 0.30, harmonic 0.30, energy 0.25, repetition 0.15. The
   disqualifiers short-circuit, because a disqualifier is absolute and
   must not be overridable by a high score elsewhere.
2. **Handles guest requests**: a request overrides the score entirely,
   subject only to the tempo and key disqualifiers. A request that fails
   those is HELD and played at the next point where it fits, not dropped.
3. **Models the night** as a four-phase energy curve with the brief's
   breathers every ~40 minutes and the release that comes down.
4. **Builds the transition PLAN**, with every gain and EQ ramp computed at
   plan time, so a stalled main thread cannot derail a transition.

### THE 6% LIMIT IS IN CODE

`build_transition` returns `None` for a track over the limit, and
`score_track` disqualifies it. The planner picks a DIFFERENT TRACK rather
than stretch harder.

### THE TESTS FOUND FOUR REAL BUGS

`scripts/dj/test_transition.py` - 49 checks, all passing.

| Bug | What was wrong |
|---|---|
| the Camelot wheel | it was ONE 24-entry circle. It is TWO circles of twelve, one per mode, and a harmonic distance is measured WITHIN a mode. The relative major/minor is the one relationship that crosses between them, and it is free |
| the bass swap | the outgoing ramp ended at beat 16 and the incoming at beat 32, so they NEVER crossed and both kick drums played from beat 9. The curves are now split at the crossover so they cross at beat 16 by construction |
| cut_on_drop | it compared bar 0 with bar 1 and wanted bar 1 to be louder. That is not a drop - a drop is a sudden loud entrance, so the first bar is now read against the track's own baseline |
| the 6% limit | it rejected a track at EXACTLY 6%, because of floating point. There is now a tolerance, because a percentage must not reject a track that is exactly at the limit |

## WHAT IS NOT IN THIS PHASE

- The playback half of the engine: `load`, `cue`, `play`, `transition`,
  `setGain`. The PLANNER half of `transition` is done; the Web Audio
  EXECUTOR is not.
- Stem separation (htdemucs), which needs torch on the MPS backend.
- The time-stretch limit, the loudness normalisation, the energy curve.
- Any UI, including the manual grid-correction screen.
- Anything on the site.

## HOW TO RUN IT

    bash scripts/dj/setup_env.sh
    .venv-aidj/bin/python scripts/dj/make_test_tracks.py tests/fixtures/generated
    .venv-aidj/bin/python scripts/dj/run_beatgrid_gate.py
    .venv-aidj/bin/python scripts/dj/test_transition.py

`setup_env.sh` is the whole environment setup and it ends by proving the
stack runs. `run_beatgrid_gate.py` exits non-zero if any track fails,
and so does `test_transition.py`, so both can be CI checks.
