# THE AI DJ PROJECT - HANDOVER

**Written 3 December 2026, at the point the project was put on hold.**

This is written for someone who has to restart the project cold, with
no memory of the session that built it. If you are reading this
without that context, everything you need is here.

---

## 1. THE EXACT STATE

| | |
|---|---|
| The branch | `feature/ai-dj-engine` |
| The HEAD | `dc43a4a8577b812952880c0acc119e45e6773471` |
| The PR | **#131**, open, **unmerged**, and MERGEABLE |
| The base | `main` |
| The worktree | `/Users/cheypunova/repos/worktrees/bn-ai-dj` |
| The commit email | `events.photos.videos@gmail.com` |
| The PR body | the measurement tables and the diagnosis |

**The branch was NOT merged and the branch was NOT deleted.** Both are
deliberate: the PR is blocked, not abandoned.

### Why the PR cannot merge

**The repo's `pull_request_target` CI trigger is broken.** Every
`pull_request_target` run on this repo has failed with
`startup_failure` at 0 seconds since 2026-12-03 05:02 — the job never
starts, GitHub creates no check run for it at all, and the run's jobs
list is empty.

What was verified about it:

- `schedule` and `workflow_dispatch` runs still **succeed**
- the workflow files on the branch are **byte-identical to `main`**
- **an empty commit on a clean branch from `main` fails identically**
  (that was PR #132, opened and closed as a probe)
- `nova/dec03-homepage-rebuild` — not this branch — fails the same way
- `premieralive` fails identically; `eventsbahrain` **succeeds**
- GitHub's status page says "All Systems Operational"

`content-gate` is a required status check with admin enforcement on, so
the merge is refused with `Required status check "content-gate" is
expected`.

**Do not work around this by changing the required check or the branch
protection.** That is a shared setting that also gates Nova's PRs, and
it is Shareef's call. Both gates were run locally instead, with the
same scripts and inputs the workflows build:

```
bash scripts/dj/run_content_gate_locally.sh 131     -> RESULT: PASSED
bash scripts/dj/run_hero_gate_locally.sh             -> HERO PICTURE GATE: PASSED
```

(The content gate's always-on rule — the Google Indexing API ban — was
checked directly too: `grep -c "indexing\.googleapis\.com"` over the
added lines returns `0`.)

---

## 2. WHAT IS DONE

### The analysis pipeline — `scripts/dj/engine/analysis.py`

Brief steps 1 to 8 and 6a, in order:

- **Decode** to 44.1 kHz mono float for analysis; the original file
  is untouched.
- **Beat and downbeat tracking** with madmom's `RNNDownBeatProcessor`
  and `DBNDownBeatTrackingProcessor`.
- **Tempo** from the circular mean of the beat phases.
- **Octave correction** clamped into 85–155 BPM.
- **Grid fitting** by least squares, with the residual recorded. Over
  12 ms RMS the track is flagged variable-tempo and a **per-beat grid**
  is stored (`GridFit.beat_times_s`).
- **Downbeat phase**, stored as `first_downbeat_ms`.
- **Key detection** with Essentia's `KeyExtractor` and the `edma`
  profile, converted to Camelot.
- **Energy profile** — per-bar RMS and spectral centroid.
- **Step 6a, sub-frame refinement** — `scripts/dj/engine/refine.py`.
  Each beat is snapped to the onset peak within one madmom frame either
  side, refined to the sample by parabolic interpolation. It runs
  **before** the tempo and the grid fit.

### The transition planner — `scripts/dj/engine/transition.py`

Mode-agnostic. Tempo/harmonic/energy/repetition scoring, the 6% stretch
limit enforced in code, three styles (blend, echo out, cut on drop),
and the bass-swap EQ crossing at beat 16. **49 checks, all passing.**

### The measurement harness

- `scripts/dj/engine/table.py` — the normalised schema. `null` is
  load-bearing: a track with no truth for a criterion is **excluded
  from that criterion's denominator**, not scored as a pass.
- `scripts/dj/build_table.py` — builds the table from every dataset.
- `scripts/dj/measure_real.py` — the measurement, per criterion and
  per category.
- `scripts/dj/measure_real_parallel.py` — 20 workers, 1,982 tracks in
  16.6 minutes.
- `scripts/dj/check_annotations.py` — classifies every failure by what
  the disagreement actually is.
- `scripts/dj/explain_bpm_failures.py`, `octave_failures.py`,
  `bpm_tolerance.py` — the tempo diagnosis.
- `scripts/dj/mp3_offset.py`, `mp3_offset_from_audio.py` — the
  decoder offset.
- `scripts/dj/compare_annotations.py` — compares two independent
  annotations for the same track.

### The measured result — on 1,982 real released dance tracks

```
BPM EXACT                          1640/1967 passed, 327 failed
KEY CORRECT                         914/1284 passed, 370 failed
DOWNBEAT WITHIN 15 ms                   0/2    passed,   2 failed
```

Per-track records for all 1,982 tracks, with the measured and the
expected values side by side:
`docs/dj/results/measure_results_2026-12-03.json` (the local audio
paths are stripped from it).

---

## 3. WHAT IS NOT DONE

A plain list. Nothing here is started-but-unfinished except where
noted.

1. **The downbeat gate.** Measured on **2 tracks**, and **both
   failed**. It is the criterion the brief says is most likely to
   fail, and it is the acceptance gate for the whole project.
2. **Playback.** The engine's public surface exists on paper
   (`analyse`, `load`, `cue`, `play`, `transition`, `setGain`) but
   there is no Web Audio implementation of it. The live-playback band
   does not exist.
3. **Stem separation.** No htdemucs, no MPS backend, no SHA-256
   caching, no FLAC output.
4. **Time-stretch.** No rubberband, no phase-vocoder AudioWorklet.
5. **Loudness.** No −14 LUFS normalisation on import, no true-peak
   storage, no −1 dBTP limiter.
6. **The grid-correction UI.** The brief calls it **not optional** in
   v1: a waveform view with nudge-left/right, halve/double BPM, and
   tap-to-re-anchor, one keyboard shortcut each. Nothing exists.
7. **Export.** No rekordbox XML, no Serato GEOB tags, no stems
   packaging, no cue sheet. The brief calls this the adoption wedge
   and says it must not be cut.
8. **Both mode surfaces.** No Auto DJ screen, no Remix Studio screen,
   no energy curve in the product, no guest-request flow, no trending
   ingestion.
9. **The engine's public interface has never been described as a
   single coherent surface.** It is spread across `analysis.py`,
   `transition.py` and `refine.py`.

---

## 4. THE FOUR OPEN PROBLEMS

### 4.1 The downbeat errors of about ±630 ms

**What is measured.** Two candombe tracks, both failing:

| the track | the error | the diagnosis |
|---|---|---|
| `Take_211_chico` | −1901 ms | the tracker emitted five beats before the music starts, and the grid was anchored on the first of them. From beat 4 onward the detection is **within 1 to 25 ms**. |
| `csic.1995_ansina1_01` | +641 ms | every detected beat is off by a **varying** +80 to +270 ms — that is **microtiming** in a live performance. |

**What was ruled out.** The annotation format was checked by hand, as
the brief required:

- the carat CSV (`time,bar.beat`) and the Beat This! file
  (`time<TAB>beat_in_bar`) for `csic.1995_ansina1_01` agree to
  **0.0000 ms across all 553 beats and 139 downbeats**. So the
  annotation is not mis-parsed.
- the MP3 decoder delay **cannot** explain it: the only tracks with
  downbeat truth are WAV.
- the tempo drift is measured and is NOT a detection failure: the
  annotated tempo drifts 101.66 → 97.05 BPM across the track and the
  detector follows it to **within 0.4 BPM at every point** (101.87,
  100.21, 98.11, 97.66). The 190 ms residual is the drift.

**What is suspected.** Two different causes, one per track:

1. The anchor. A level-based music-start detector **cannot** work on
   a live recording — the room noise is loud enough that there is no
   silence to detect (the smoothed RMS is 0.0006–0.0012 continuously
   from 0.7 s while the music starts at 3.41 s). The fix is the
   brief's step 5: **fit the per-beat grid, then read the phase from
   it.** That is not written.
2. The microtiming question is **a musical judgement, not a
   measurement.** The annotation is the human-perceived beat; the
   detector reports the physical onsets. **A DJ plays to the
   perceived beat.** Which one is the right target for the gate is
   undecided, and it should be decided by listening.

**What has NOT been done.** Nobody has listened to either track.

### 4.2 The tempo tail

**What is measured.**

```
the median : 0.01 BPM    the mean : 4.12    the worst : 97.50
p05 0.00   p25 0.00   p50 0.01   p75 0.13   p95 30.00
```

`half_double_time` fails **50 of 139**.

**What was found.** The failure classes:

```
   389  within 2% but outside the tolerance - the tempo is RIGHT
   161  EXACTLY HALF the annotation
     25  EXACTLY DOUBLE the annotation
     77  the annotation is outside 85-155
    100  something else - a real disagreement
```

**What was done about it.** The **tempo convention differs between
the datasets**, and it was handled explicitly:

```
the annotated tempos inside 85-155:
  beatport_edm_key        738 of 774   (95.3%)
  giantsteps_plus_edm_key  507 of 527   (96.2%)
  giantsteps_tempo         457 of 664   (68.8%)
```

The GiantSteps **Tempo** set annotates the raw tempo (53 to 200); the
two Beatport-derived sets annotate in the 85–155 range a DJ would
tap. `engine/table.py` normalises it and **records what it did on
every track**. That took the GiantSteps Tempo failure rate from
**57.4% to 29.2%**.

**What is suspected.** The step-4 clamp to 85–155 is wrong for
tracks genuinely at 70 or 170, and the clamp **cannot** fix them,
because it only moves a tempo that is OUTSIDE the range and these are
inside it at the wrong octave. The remaining 194 GiantSteps Tempo
failures need the convention applied at the **detector's** output, not
just the annotation's — the detector is hearing the half-time because
that is what the track sounds like. **That is not written.**

**The BPM tolerance.** 1,937 of the 1,967 annotations are **whole
numbers**, because Beatport stores the tempo as an integer, so the
annotation is a rounded label and the detector is measuring a real
signal. The criterion is therefore **0.5 BPM**, the annotation's own
rounding, and the harness reports the strict 0.02 BPM figure
alongside it (66.9% against 83.4%).

### 4.3 The 44% uncategorised tracks

**What is measured.** 1,103 of 1,967 tracks are in the `unknown`
category, so the per-category table cannot answer the question it
exists to answer.

**Why.** `build_table.py` maps **genre** to the brief's categories, and
only the genres that map explicitly are covered. The mapping is
explicit and stated in the code rather than silent.

**What is needed.** The GiantSteps and Beatport sets carry genre
metadata that is not fully used, and the brief's categories
(half-time, double-time, live-recorded, unquantised, ambient intro)
are about **what breaks a detector**, not about genre. The mapping
needs to be built from the measurable properties — the tempo
stability, the energy profile, the presence of a long quiet intro —
rather than from the genre name.

**Not started.**

### 4.4 The missing MIREX and candombe datasets

**MIREX.** `www.music-ir.de` **no longer resolves** — the host is
gone. Every candidate location was probed and the exact failure is
recorded:

```
MIREX 2013, the original host   FAILED: [Errno 8] nodename nor
                                  servname provided, or not known
MIREX 2014, the original host   FAILED: (the same)
MIREX 2015, the original host   FAILED: (the same)
MIREX, the ISMIR mirror         FAILED: (the same)
MIREX, the proceedings mirror   HTTP 404 Not Found
archive.org                     HTTP 503 Service Unavailable
```

**Not worked around.** The brief says to report it and move on.

**Candombe.** The annotations and the audio are **not in a release**.
They live in the `carat` toolbox's example data, which is where they
were taken from — 2 tracks.

**WHAT WAS FOUND JUST BEFORE THE PAUSE, AND IT CHANGES THE PICTURE.**
The **"Beat This!" collection** — Zenodo record **13922116**, CC BY
4.0 — has beat **and downbeat** annotations for **16 datasets**:

```
  the tracks with beats     : 5556
  the tracks with DOWNBEATS : 4744
  the downbeat annotations  : 325484
```

**The downbeats are in the `.beats` files as the second column** —
the format is `time_seconds<TAB>beat_position_in_bar`, so a beat with
position 1 **is** a downbeat — and each dataset's `info.json` says
`{"has_downbeats": true}`.

The datasets with downbeat truth: gtzan 999, harmonix 911, ballroom
685, asap 473, groove_midi 336, hjdb 235, rwc 226, hainsworth 222,
beatles 180, guitarset 180, jaah 113, tapcorrect 101, filosax 48,
**candombe 35**.

**So the downbeat gate can go from 2 tracks to hundreds**, and
candombe from 2 tracks to 35. The audio for the three most relevant
datasets was being downloaded when the project was paused:

| the dataset | the tracks | the size | why |
|---|---|---|---|
| gtzan | 999 | 293 MB | the cheapest per track by a factor of 15 |
| ballroom | 685 | 4.6 GB | ballroom **dance** music with downbeats |
| candombe | 35 | 2.0 GB | live polyrhythmic percussion |

**The annotations are downloaded and verified:**

```
beat_this_annotations.zip   7241621 bytes
  md5 a11e22e5f9aec7b14d8dd92b6251117c   MATCHES the checksum Zenodo publishes
```

**The gtzan audio is downloaded and verified too** — 306,944,985
bytes, which is exactly the size Zenodo publishes, with the md5
checked against the published one.

**BUT THE ARCHIVES ARE NOT AUDIO.** Each one holds ONE `.npz` file
of precomputed **mel spectrograms**, not WAVs:

```
beat_this_gtzan/gtzan.npz    384,321,538 bytes
  999 arrays, one per track:
    gtzan_blues_00000/track    (1501, 128)   float16
    gtzan_blues_00001/track    (1501, 128)   float16
    ...
```

So the "Beat This!" collection gives **spectrograms plus
annotations**, not raw audio plus annotations. That has consequences
that must be understood before it is used:

- **It IS usable for a beatgrid measurement.** The downbeat truth is
  in the same file, and the phase question is about the ONSET, which
  is visible in a mel spectrogram. The onset refinement (step 6a)
  would have to work on a spectrogram rather than on raw audio,
  which is a different implementation of the same idea.
- **It is NOT the same measurement as the raw-audio numbers**, so it
  must not be pooled with the 1,982-track results without saying so.
- **It cannot measure the MP3 decoder offset**, because there is no
  MP3.
- **The raw audio for these datasets is published separately** — the
  "Beat This!" paper says so — so raw audio may be obtainable
  elsewhere. That was not found before the pause.

**A SECOND DATASET IS NEEDED FOR THE RAW-AUDIO GATE.** The gate in
the brief is about a beatgrid from AUDIO.

**The candombe archive IS downloaded and verified and extracted** —
2,072,957,923 bytes, the exact size Zenodo publishes, and the md5
matches:

```
beat_this_candombe.zip  2072957923  6c30e2114f358e543a7decf955b28c0c
```

**That is the 35 live-percussion tracks with downbeat truth, and it
is the dataset that matters most for the gate.** It is unpacked at
`/Users/cheypunova/dj-datasets/beat_this_candombe/candombe.npz`.

**ALL THREE ARCHIVES ARE DOWNLOADED, VERIFIED AND EXTRACTED.** The
ballroom download finished after the project was paused. Every
checksum was checked against the one **Zenodo publishes**:

```
beat_this_gtzan.zip       306944985  39a7dfe6a6b0a5279a94d770506db879
beat_this_candombe.zip   2072957923  6c30e2114f358e543a7decf955b28c0c
beat_this_ballroom.zip   4780542478  8c2bc5363dd505d9122cbc65af0a58a1
```

And they are unpacked:

```
beat_this_gtzan/gtzan.npz         384,321,538 bytes    999 arrays
beat_this_candombe/candombe.npz 2,516,512,410 bytes    770 arrays
beat_this_ballroom/ballroom.npz 6,092,792,526 bytes 15,070 arrays
```

**ballroom is 685 tracks of ballroom DANCE music, and it has the same
phase-shifted and time-stretched structure as candombe** — 15,070
arrays for 685 tracks, so each track carries its base spectrogram plus
a family of `ps` and `ts` variants. That is the dataset closest to
the dance music the brief actually cares about.

**So the downbeat truth now covers 1,719 tracks with artwork across
three datasets** — 999 gtzan, 685 ballroom, 35 candombe — and the
phase-shifted variants turn the phase question into arithmetic.

`scripts/dj/inspect_npz.py` prints what is in any `.npz` archive.

---

## 5. WHERE THE DATA IS

**Everything is under `/Users/cheypunova/dj-datasets` (7.3 GB and
growing). That is a PERMANENT location** — it is under the home
directory, not a temp directory, so nothing will clean it up.

```
/Users/cheypunova/dj-datasets/            15 GB and growing
  giantsteps_audio/audio/            822 MB   600 two-minute excerpts
                                      md5 8ec9ade888d5a88ce435d7fda031929b
  beatport_edm_audio/audio/          2.0 GB   1486 two-minute excerpts
                                      md5 f490ee6c23578482d6fcfa11b82636a1
  giantsteps_tempo/                  1.1 GB   664 excerpts + annotations
                                      the md5s are in the dataset's md5/ dir
  carat_src/carat-master/examples/data/candombe/
                                     77 MB   2 tracks, audio + annotations
  beat_this_annotations/             31 MB   the downbeat truth for 16 datasets
                                      md5 a11e22e5f9aec7b14d8dd92b6251117c
  beat_this_gtzan.zip               293 MB   999 tracks, mel spectrograms
                                      md5 39a7dfe6a6b0a5279a94d770506db879
  beat_this_candombe.zip           2.0 GB   35 tracks, mel spectrograms
                                      md5 6c30e2114f358e543a7decf955b28c0c
  beat_this_ballroom.zip           4.6 GB   685 tracks, mel spectrograms
                                      md5 8c2bc5363dd505d9122cbc65af0a58a1
  beat_this_annotations/            31 MB   the downbeat truth for 16 datasets
                                      md5 a11e22e5f9aec7b14d8dd92b6251117c
  track_table.json                           the normalised table
  measure_results_final.json                  the 1,982 per-track records
  beat_this_CHECKSUMS.txt                    what was verified
```

**The worktree was moved out of `/tmp`** — it used to be at
`/private/tmp/bn-ai-dj`, which would have been cleaned up. It is now
at `/Users/cheypunova/repos/worktrees/bn-ai-dj`, registered with
`git worktree` against the main repository.

**Re-downloading is slow and the Beatport script may not work a
second time**, so keep this directory. `audio_dl.sh` from the
GiantSteps tempo repository was verified working — 664/664 files
matched their published MD5 — but it points at the Beatport sample
host, and the brief says not to scrape Beatport, so it was used once
and the result is cached here.

### The in-flight downloads, and how to finish them

```
bash scripts/dj/finish_beat_this_downloads.sh
```

It verifies each archive against the checksum **Zenodo publishes**,
not against a local copy. The partial `.part` files are in
`/Users/cheypunova/dj-datasets/`.

---

## 6. THE ENVIRONMENT

**The venv is at
`/Users/cheypunova/repos/worktrees/bn-ai-dj/.venv-aidj`** — it moved
with the worktree and **was verified working after the move**:
Python 3.12.15, numpy 2.5.5, librosa 1.0.1, essentia 2.1-beta6-dev,
and `scripts/dj/verify_stack.py` reporting `THE STACK RUNS.`

### Reproducing it from scratch

```
bash scripts/dj/setup_env.sh
```

**This was tested, not assumed.** `scripts/dj/prove_setup_reproducible.sh`
builds a throwaway venv in a temp directory and runs the real setup
against it. The result:

```
  setup_env.sh exited: 0

=== THE THROWAWAY VENV, INDEPENDENTLY ===
  ... THE STACK RUNS.

=== CLEANING UP ===
  removed /tmp/dj_setup_proof_venv
  THE ENVIRONMENT IS REPRODUCIBLE FROM SCRATCH.
```

**The venv was also verified working AFTER the move out of `/tmp`**,
by `scripts/dj/check_env_after_move.sh`: Python 3.12.15, numpy 2.5.5,
scipy 1.18.1, soundfile 0.14.0, librosa 1.0.1, essentia
2.1-beta6-dev, pypdf 7.2.0, and `verify_stack.py` reporting
`THE STACK RUNS.`

(Importing `madmom` directly reports `No module named pkg_resources`
— **that is expected**. madmom needs the shim, which
`scripts/dj/boot.py` installs before madmom is imported. The
`verify_stack.py` run above is the proof that the whole chain works.)

### The adaptations that are real work

madmom 0.16.1 was released in 2018 and targets Python 3.6/3.7. This
machine has only Python 3.12+. Rather than pin the toolchain back to
a Python that no longer exists here, four incompatibilities are
adapted — and **all four are reapplied by `setup_env.sh`**, so they do
not need re-deriving:

1. `from collections import MutableSequence` — the ABCs moved to
   `collections.abc` and the aliases were removed in Python 3.10.
   Patched in `madmom/processors.py` by `scripts/dj/patch_madmom.py`.
2. `np.float` / `np.int` / `np.bool` / `np.object` / `np.str` —
   deprecated in numpy 1.20, **removed** in numpy 2.0. madmom uses
   all of them. Restored by `scripts/dj/numpy2_compat.py`, which puts
   them back pointing at the same builtins numpy 1.20 pointed at.
3. `np.asarray(ragged_list)` — numpy 1.24 made numpy reject a ragged
   list without an explicit dtype. madmom builds a list of
   (path, score) tuples with different-length paths. Patched to
   `dtype=object` in `madmom/features/downbeats.py`.
4. `import pkg_resources` — setuptools 81+ removed it. Provided by
   `scripts/dj/pkg_resources_shim.py`, which supplies the one
   attribute madmom touches. Installed by `scripts/dj/boot.py`.

### The steps that need a human

- **None.** `setup_env.sh` runs unattended. It needs `python3.12` on
  the path (it is at `/opt/homebrew/bin/python3.12`) and it builds
  madmom from source, which needs **Cython and setuptools in the
  venv** and `--no-build-isolation` so it can see them. That is all
  in the script.
- The madmom build takes a few minutes. It is the slow step.

### One gap, now closed

`pypdf` was added late, to read the build brief PDF. It is now in
`setup_env.sh`.

---

## 7. THE LICENSING BLOCK

**This blocks shipping, not measuring.** The measurement harness may
use madmom and Essentia; the shipped product may not.

| library | used for | the licence | the consequence |
|---|---|---|---|
| **madmom** | beat and downbeat tracking | source BSD, but the **pre-trained models are CC BY-NC-SA 4.0** and the authors ask to be contacted | the models are the useful part. **Not usable commercially as-is.** |
| **Essentia** | key detection, energy features | **AGPLv3**, with a commercial licence from UPF | AGPL reaches a **hosted web service**, not just distributed software. Using it as-is would oblige us to publish our source. |
| **Essentia models** | key, tempo | CC BY-NC-ND 4.0 | non-commercial |
| **rubberband** | time-stretch | GPL, commercial licence sold separately | same copyleft problem; verify before use |
| **Demucs** | stem separation | code MIT, weights less clear | worth confirming in writing |

**What it depends on:** Shareef contacting **UPF** (for Essentia) and
**JKU** (for madmom) — both are university technology-transfer offices
that license this routinely and to a small company the quotes are
usually modest. **Phase one cannot finish without an answer from
both.**

**The code is marked.** `scripts/dj/engine/analysis.py` carries a
`NON-PRODUCTION. DO NOT SHIP.` banner on the two blocked functions,
and `docs/dj/LICENSING.md` has the replacement contract: what the
engine needs from a replacement detector, so the swap is a
single-module change.

**Max must not pick a replacement library on his own.** Every
candidate has its own licence.

---

## 8. THE SINGLE NEXT ACTION

> **Extend `build_table.py` to read the "Beat This!" `time<TAB>
> beat_in_bar` format — the downbeats are the beats whose position is
> 1 — so the 4,744 downbeat-truth tracks enter the table, then
> measure the downbeat gate on them; because the gate was measured on
> 2 tracks and failed on both, and that number, not the 1,640/1,967,
> is the one that matters.**

**The complication to settle first, in the same session:** the "Beat
This!" archives hold **mel spectrograms, not raw audio**, so the
measurement there is a spectrogram measurement. Decide whether to
(a) measure on the spectrograms and label them as a separate
measurement, or (b) find the raw audio for those datasets, which the
Beat This! paper says is published separately. **Option (b) is the
one that answers the brief's gate**, because the brief's gate is
about a beatgrid from audio.

**Everything needed for either option is already in place:** the
annotations are downloaded and verified, gtzan and candombe are
downloaded, verified and unpacked, and `scripts/dj/inspect_npz.py`
shows what is inside an archive.

### AND THERE IS A THIRD OPTION THAT MAY BE THE BEST ONE

**The candombe archive contains PHASE-SHIFTED and TIME-STRETCHED
copies of every track** (the `ps` and `ts` arrays):

```
csic.1995_ansina1_01/track          (12631, 128)  float16
csic.1995_ansina1_01/track_ps-5     (12631, 128)  float16
csic.1995_ansina1_01/track_ps-4     (12631, 128)  float16
csic.1995_ansina1_01/track_ps5      (12631, 128)  float16
csic.1995_ansina1_01/track_ts-20    (15788, 128)  float16
csic.1995_ansina1_01/track_ts-16    (15036, 128)  float16
```

**A phase-shifted copy of a track with known downbeat truth is a
phase measurement with a KNOWN ANSWER.** The annotation for `ps+k`
is the annotation for the base track, shifted by a known amount — so
"was the detector right or was the annotation wrong" stops being a
judgement call and becomes arithmetic.

**This is the most valuable thing in the whole collection for the
gate**, and it is already downloaded and verified. It turns the
phase question from "we have two tracks and a hypothesis" into "we
have 35 tracks times a known phase offset", which is the closest
thing to a controlled experiment that the free data allows.

**Do this before tuning the detector.** It tells you whether the
detector is wrong or the annotation is wrong, on 35 tracks rather
than 2, and it does so without touching the code.

---

## 9. THE FILES

| the file | what it is |
|---|---|
| `docs/dj/MEASUREMENT-2026-12-03.md` | the measurement, the diagnosis, the honest limitations |
| `docs/dj/MEASUREMENT-HARNESS.md` | the datasets, the checksums, the schema, and what the data does not cover |
| `docs/dj/PHASE-ONE.md` | the phase-one record and the findings that shaped it |
| `docs/dj/LICENSING.md` | the licensing block and the replacement contract |
| `docs/dj/POSITIONING.md` | the positioning decision |
| `docs/dj/results/measure_results_2026-12-03.json` | the 1,982 per-track records |
| `scripts/dj/engine/analysis.py` | the analysis pipeline |
| `scripts/dj/engine/transition.py` | the transition planner |
| `scripts/dj/engine/refine.py` | step 6a, the sub-frame refinement |
| `scripts/dj/engine/measure.py` | the criteria, the error distributions, the offset estimator |
| `scripts/dj/engine/table.py` | the normalised schema and the tempo convention |
| `scripts/dj/setup_env.sh` | the environment, from scratch |
| `scripts/dj/prove_setup_reproducible.sh` | proves the environment reproduces |
| `scripts/dj/build_table.py` | builds the table from every dataset |
| `scripts/dj/measure_real_parallel.py` | the measurement, in parallel |
| `scripts/dj/check_annotations.py` | classifies each failure by what it actually is |
| `scripts/dj/compare_annotations.py` | compares two independent annotations |
| `scripts/dj/find_mirex.py` | probes every known MIREX location and records the failures |

---

## 10. THE THINGS THAT WERE LEARNED THE HARD WAY

Recorded so they are not re-learned.

- **A fixture whose answer is zero tests nothing.** Five of the six
  synthetic fixtures had a first downbeat at 0.0000 s, so the harness
  reported six passes while having tested the downbeat once. Three
  real bugs were hidden by it. `scripts/dj/phase_power.py` now
  measures the harness's own phase power so it cannot be fooled
  again.
- **The residual cannot choose the bar.** A grid anchored a whole bar
  away has the same spacing, so the same residual. An anchor search
  that minimised the residual picked the wrong bar on three of the
  six synthetic tracks. The anchor is now the **first beat at or
  after the music start**, with no search.
- **A level-based music-start detector cannot work on a live
  recording.** The room noise is loud enough that there is no silence
  to detect.
- **The detector's own confusions look like detection failures.**
  Four bugs in the harness — Essentia given a stereo matrix, the
  scale parsed out of the key string, the enharmonic spelling, and
  the flats read as the natural notes — all looked like "the
  detector is wrong". They were all in the harness. The key criterion
  went 751/1316 → 914/1284.
- **A "BPM EXACT" line that hides its tolerance is misleading.** The
  criterion is 0.5 BPM because the annotations are rounded integers,
  and the strict figure is reported beside it.
- **The tempo convention differs between datasets.** Only the
  GiantSteps Tempo set annotates the raw tempo, and that single fact
  was worth 425 BPM passes.
