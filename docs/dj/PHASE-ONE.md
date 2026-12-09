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

### THE GROUND TRUTH IS NOT THE BRIEF'S SET, AND NOT A SMALLER VERSION OF IT

The brief is explicit:

> Synthetic fixtures do not count toward this gate and are not a smaller
> version of it. A generated track whose first downbeat is at 0.0000 s
> tests no phase at all - the answer is zero and any detector returns
> zero. A harness of such fixtures can report six passes while having
> tested the downbeat once.

That is correct, and it was true of the first version of these
fixtures. `scripts/dj/phase_power.py` measures the PHASE POWER of the
set - how many tracks have a ground truth of zero, and how many
distinct phase cases there are.

Before the fixtures were fixed:

```
  tracks in the set                    : 6
  whose ground-truth downbeat is 0.0000 : 5
  whose ground-truth downbeat is not 0  : 1
  distinct phase cases actually tested: 1
```

ONE phase case in six tracks. The harness was reporting six passes
while having tested the downbeat once.

Every fixture now has its first downbeat at a NON-ZERO offset derived
from the track's own identity - not zero, different in every track,
not a whole number of beats, and not guessable:

```
  tracks whose ground-truth downbeat is 0.0000 : 0
  distinct phase cases actually tested         : 6
```

**These are still synthetic tracks, and they still do not count toward
the 38-of-40 gate.** They are a harness SELF-TEST: they prove the
measurement is sound and that the phase is actually being measured.

They say NOTHING about the 10 afro house tracks with live percussion,
which is where the brief says the real risk is. Shareef's tracks and
his DAW taps are still required.

### THE RESULT

```
track                 exp bpm  got bpm   exp down   got down       d_ms   resid_ms  result
--------------------------------------------------------------------------------------------------------
four_on_the_floor.wa   124.00   124.00     1.2968     1.2900       6.77       1.21  PASS
swing.wav              126.00   126.00     2.6714     2.6630       8.43       4.55  PASS
ambient_intro.wav      122.00   122.00    11.9066    11.9010       5.56       1.49  PASS
half_time.wav          128.00   128.00     3.8625     3.8560       6.50       1.17  PASS
double_time.wav        126.00   126.01     3.0429     3.0360       6.86       1.62  PASS
variable_tempo.wav     124.00   115.37     2.6274     3.1010     473.58     139.45  FAIL-known
--------------------------------------------------------------------------------------------------------

=== THE COUNTS ===
  tracks measured : 6
  passed          : 5
  failed          : 1
  of which known  : 1
  pass rate       : 5/6
```

Every ground truth is non-zero and different. The phase errors are
5.56 to 8.43 ms against the brief's 15 ms, and the grid residual is
1.2 to 4.6 ms.

A KNOWN FAILURE IS STILL A FAILURE. The variable-tempo track does not
meet the criterion, so it is counted in the failed total, it does not
inflate the pass count, and the reason is printed in the table and
beneath it. The gate EXITS 1 when a track fails, so it can be a CI
check.

The BPM tolerance is 0.02 BPM - 0.016%, about 0.2 ms of accumulated
phase over a 10-bar phrase. It is written down rather than hidden in
a comparison.

## STEP 6a - SUB-FRAME REFINEMENT

madmom's beat positions are on a 100 frames-per-second grid, so every
one of them is a multiple of 0.01 s, while the true downbeat is almost
never on that grid:

```
  detected positions that are multiples of 0.01 s: 5 of 5
  the true positions that are OFF the 10 ms grid:   6 of 6
```

And the error is BIASED, not noisy - madmom's beats against the true
grid ran -6.77, -10.65, -4.52, -8.39, -12.26, -6.13, -10.00,
-13.87, -7.74, -11.61 ms. Mean -8.36 ms, every one negative.

`scripts/dj/engine/refine.py` snaps each beat to the ONSET PEAK
within one madmom frame either side, refined to the sample by
parabolic interpolation. It runs BEFORE the tempo and the grid are
fitted, so the whole grid is built on refined positions.

Two details decide whether it works at all:

- the onset envelope is **median-filtered** - the raw flux envelope has
  a broad noisy maximum, and snapping to the top of a broad maximum
  is unreliable
- the peak must be a **local maximum** standing clear of its own
  **local** neighbourhood - a global threshold rejected 50 of 64 beats
  and the refinement did nothing

```
  the RAW beat error, mean |e|      ->  the REFINED beat error, mean |e|
    8.90 ms -> 7.25 ms      (four_on_the_floor)
    6.87 ms -> 4.29 ms      (swing)
    9.79 ms -> 7.10 ms      (half_time)
    7.74 ms -> 6.84 ms      (double_time)
```

All 64 beats move, none are rejected, and the grid residual drops from
3-7 ms to 1.2-4.6 ms.

## THREE REAL FINDINGS, EACH WITH ITS FIX

### 1. THE MEDIAN INTER-BEAT INTERVAL IS THE WRONG ESTIMATOR - NOW CORRECTED IN THE BRIEF

The brief originally said "derive BPM from the median inter-beat
interval of the tracked beats". Followed literally, it fails the "BPM
exact" gate.

madmom's tracker emits beat positions on a 100 frames-per-second grid,
so every beat time is quantised to 10 ms. At 124 BPM the true interval
is 0.483871 s and the quantised intervals come out 0.48, 0.49, 0.48,
0.49... The MEDIAN of that set is 0.480, which is 125.0000 BPM - one
full BPM wrong.

Measured on the generated tracks:

| estimator | worst error |
|---|---|
| **median** (as originally specified) | **1.0000 BPM** |
| mean | 0.0249 BPM |
| **circular mean of the beat phases** | **0.0067 BPM** |

The CIRCULAR MEAN of the beat phases is used. It is the same maths as
the grid fit in step 5, so the tempo and the grid are guaranteed to
agree - which is exactly what brief step 3 is protecting against - and
the +/-10 ms frame error averages out around the circle instead of
piling up in a median.

**The brief was corrected on 3 Dec 2026 to specify the circular mean**,
with this reasoning, so this is no longer a deviation. It is now the
specified behaviour.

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

### 3. THE GRID MUST BE ANCHORED ON THE FIRST BEAT, PLAINLY

The grid origin has to BE the first beat of the track, so grid index 0
is the first beat and the bar phase computed from the index is
meaningful. A grid anchored at a random beat makes the phase arbitrary.

The grid's SPACING comes from the tempo and its ORIGIN comes from the
first beat. That is the whole fit.

A version of this took the first beat's phase MODULO THE PERIOD
relative to zero and subtracted it. That is meaningless - the phase
relative to zero says nothing about the phase relative to the grid -
and it put the origin 161 ms before the first beat with a residual of
162 ms. Anchoring plainly gives a residual of 3 ms.

### 4. A FIXTURE WHOSE ANSWER IS ZERO HIDES EVERY BUG IN THE HARNESS

This is the most important finding in the phase, and it came from the
brief's own criticism.

Three bugs were invisible while the ground truth was 0.0000 s, and all
three appeared the moment the lead-in became non-zero:

1. **The generator added the lead-in twice.** `bar_start` already
   included it, and the ground truth added it again, so every beat
   position was double the lead-in. Multiplying by zero hides it.
2. **The variable-tempo fixture lost its lead-in** when it re-rendered
   the track, so its first beat landed at 0.0.
3. **The variable-tempo fixture's bass loop started before the
   lead-in.** The bass is a 0.4 s decaying sine, so it bled into the
   silence and created transients at 0.23 s that madmom read as beats
   - and the whole grid was anchored on a beat that does not exist in
   the music.

A harness of zero-valued fixtures cannot tell a correct detector from a
lucky one. `scripts/dj/phase_power.py` now measures that power
directly, so it cannot be fooled again.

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
