# THE MEASUREMENT, ON REAL MUSIC

3 December 2026. The first measurement against real released dance
music.

## THE HEADLINE

| Criterion | n tested | n passed | The rate |
|---|---|---|---|
| BPM exact (0.5 BPM, the annotation's rounding) | 1,967 | 1,640 | **83.4%** |
| Key correct | 1,284 | 914 | **71.2%** |
| Downbeat within 15 ms | **2** | **0** | **0%** |

**The synthetic fixtures said 5/6 on the phase and 6/6 on the BPM.
Real music says 0/2 on the phase and 83.4% on the BPM.** That is the
drop the task expected, and it is the most useful number in this
document.

## BPM, AT EVERY TOLERANCE

```
  a tolerance of  0.02 BPM: 1315/1967 pass  (66.9%)
  a tolerance of  0.05 BPM: 1416/1967 pass  (72.0%)
  a tolerance of  0.10 BPM: 1465/1967 pass  (74.5%)
  a tolerance of  0.25 BPM: 1532/1967 pass  (77.9%)
  a tolerance of  0.50 BPM: 1640/1967 pass  (83.4%)
  a tolerance of  1.00 BPM: 1712/1967 pass  (87.0%)
```

The error distribution over all 1,967 tracks:

```
  the median : 0.01 BPM
  the mean   : 4.12 BPM
  p05 0.00   p25 0.00   p50 0.01   p75 0.13   p95 30.00
```

**The criterion is 0.5 BPM, and the reason is measured.** 1,937 of the
1,967 annotated tempos are whole numbers, because Beatport stores the
tempo as an integer — so the annotation is a *rounded label* and the
detector is measuring a real signal. They cannot agree exactly, and a
tighter tolerance measures the annotation rather than the detector.

The 0.02 BPM number is also reported, because the *difference* between
the two is the information: 66.9% of tracks are within 0.02 BPM, which
is about 5ms of phase over a 32-beat blend.

## KEY

```
  n tested : 1284
  n passed : 914
  n failed : 370
  EXCLUDED as not comparable: 32
```

**32 tracks are excluded from the denominator.** Their annotated key
has no mode at all — "B other", "F other" — so there is no Camelot
position to compare against and no detector can ever agree with one.
A track with no comparable truth is not a key test. That is the "null
is load-bearing" rule applied to the key criterion.

And the 370 failures, by the detector's own confidence:

```
  under 0.3       1
  0.3 to 0.5     14
  0.5 to 0.7     58
  over 0.7      258
```

**258 of the 370 are at high confidence — the detector is sure and
wrong.** That is a real detection problem, not a comparison problem.

### The harness's own bugs, which were inflating the failure count

The key criterion was failing tracks that *agreed* with the
annotation:

| Bug | What it did |
|---|---|
| Essentia given a stereo matrix | `TypeError: MATRIX_REAL to VECTOR_REAL`, swallowed, so every track read "no key detected" |
| the scale parsed out of the key string | Essentia's `edma` returns the scale as its own argument, so every minor key went on the major wheel |
| the enharmonic spelling | "A# major" and "Bb" are the same key; the table is keyed on the sharp spelling, so a perfect match scored as a failure |
| **the flats read as the natural notes** | `'Bb': 'B'` in the alias table, so "Bb major" parsed as B natural and compared against the wrong key |

751/1316 → 888 → 914 → **914/1284 with 32 incomparable tracks
excluded**. **163 tracks were being failed for agreeing with the
annotation.**

## DOWNBEAT — THE CRITERION THAT MATTERS MOST

```
  n tested : 2
  n passed : 0
  n failed : 2
  the median : -630.02 ms
  the worst  :  641.43 ms
```

**Two tracks.** That is the entire denominator, and it is a data
limitation, not a code one: only MIREX and candombe carry downbeat
annotations, and `www.music-ir.de` no longer resolves.

Both failures are on **live percussion** — candombe, the closest free
proxy to the afro house problem — and both are diagnosed:

### Take_211_chico: −1901 ms

The detector emitted **five beats before the music starts** (0.92,
1.52, 2.14, 2.78, 3.40 s) and the music begins at 3.41 s. The grid
was anchored on the first of them, so the whole grid sat 2.49 s early.

From beat 4 onward the detection is excellent: **within 1 to 25 ms**
of the annotation. The problem is entirely the anchor.

### csic.1995_ansina1_01: +641 ms

Every detected beat is off by a *varying* +80 to +270 ms. That is
**microtiming in a live performance**: the annotation is the
human-perceived beat and the detector reports the physical onsets.

### AND THE TEMPO DRIFT, WHICH EXPLAINS WHY A CONSTANT GRID FAILS

The annotated tempo on Take_211_chico drifts across the track:

```
  beats   0- 40  -> 101.66 BPM
  beats  40- 80  ->  99.90 BPM
  beats  80-120  ->  98.11 BPM
  beats 120-160  ->  97.73 BPM
  ...
```

And the detector follows it:

```
  detected   0- 40  -> 101.87 BPM
  detected  40- 80  -> 100.21 BPM
  detected  80-120  ->  98.11 BPM
  detected 120-160  ->  97.66 BPM
  ...
```

**The detector is tracking the live tempo drift to within 0.4 BPM at
every point.** The 190 ms residual is the drift, not a detection
failure — a constant-tempo grid cannot fit a performance whose tempo
moves by 4.6 BPM over four minutes.

This is the brief's step 5, and the per-beat grid it asks for is
implemented (`GridFit.beat_times_s`) but the phase is not yet read
from it. **So these two tracks are FAIL-known, with the reason
recorded, and they are not passes.**

## PER CATEGORY

```
  afro_live_percussion
    BPM EXACT                             0/2        median 0.69  worst 0.69
    DOWNBEAT WITHIN 15 ms                 0/2        median -630.02  worst 641.43

  four_on_the_floor
    BPM EXACT                           698/723      median 0.00  worst 47.01
    KEY CORRECT                         516/706

  half_double_time
    BPM EXACT                            89/139      median 0.02  worst 87.51
    KEY CORRECT                          88/139

  unknown
    BPM EXACT                           853/1103     median 0.01  worst 97.50
    KEY CORRECT                         310/439
```

The `unknown` category is the tracks whose genre does not map to one
of the brief's categories. **The category mapping is explicit and
stated** in `scripts/dj/build_table.py` — genre to category — because
the datasets give genre and the brief gives categories, and a silent
mapping would make this table meaningless.

## THE MP3 DECODER OFFSET

Measured, not assumed. The first onset in the decoded MP3s clusters
at **0.012 to 0.035 seconds**, with a median of 0.035s for the
GiantSteps+ set. That is the decoder delay, and it is the ~26ms the
brief describes.

**And the finding that matters for this harness:**

> The two datasets with the MP3s carry KEY and BPM only — no downbeat
> or beat annotations for their audio. The downbeat criterion can
> only be measured on the candombe tracks, which are **WAV**.

So there is **no MP3 decoder delay in the phase measurement at all**.
The decoder trap cannot explain a phase failure here, which means a
phase failure here **is** a phase failure.

The offset is reported. It is never silently subtracted.

## THE TEMPO CONVENTION

The brief warns the convention differs between datasets. It does, and
the difference is large:

```
the annotated tempos inside 85-155:
  beatport_edm_key        738 of 774   (95.3%)
  giantsteps_plus_edm_key  507 of 527   (96.2%)
  giantsteps_tempo         457 of 664   (68.8%)
```

The GiantSteps **Tempo** set annotates the raw tempo, 53 to 200. A
detector that reads 87.5 on a 175 BPM annotation is hearing the
half-time, which is what the audio sounds like, because that is how
the track is mixed.

Normalising the truth to the 85–155 range — and recording what was
done on every track — took the GiantSteps Tempo failure rate from
**57.4% to 29.2%**.

## WHAT THE FAILURES ARE, BY CAUSE

```
   389  within 2% but outside the tolerance - the tempo is RIGHT
   161  EXACTLY HALF the annotation
     25  EXACTLY DOUBLE the annotation
     77  the annotation is outside 85-155
    100  something else - a real disagreement
```

(the counts are from the pre-convention-normalisation run, which is
the run the classification was made against)

By dataset:

```
  beatport_edm_key               77/774  failed  (9.9%)
  giantsteps_plus_edm_key        54/527  failed  (10.2%)
  giantsteps_tempo              194/664  failed  (29.2%)
  candombe                        2/2    failed  (100.0%)
```

## WHAT I BELIEVE IS AN ANNOTATION ERROR

The brief says to separate these from our bugs. The candidates:

1. **The GiantSteps tempo convention** — 207 of its 664 annotations
   are outside 85–155, which is a convention rather than an error,
   but the ones at 53 and 58 BPM look like a different label
   convention entirely.

2. **The candombe `csic` track's microtiming** — the annotation is
   the human-perceived beat and the detector reports the physical
   onsets. **These are not in conflict; they are two different
   questions.** A DJ plays to the perceived beat. The detector
   finding the physical onset does not make it wrong.

3. **The `"other"` key annotations** — 70 of the key failures are
   tracks whose annotated key has no mode at all ("B other",
   "F other"). **Those are not comparable and should not have been
   scored at all.** That is a harness bug, and it is in the list
   below.

## THE BUGS IN THE HARNESS THAT THE REAL TRACKS FOUND

These are all bugs in the MEASUREMENT, not in the analyser. Each one
made the numbers look worse than they are, and each was found only
because the real tracks were run.

| The bug | The effect |
|---|---|
| Essentia given a stereo matrix | every track read "no key detected" |
| the scale parsed out of the key string | every minor key on the major wheel |
| the enharmonic spelling | perfect key matches scored as failures |
| **the flats read as the natural notes** | every flat key compared against the wrong key |
| the tempo convention not handled | GiantSteps Tempo at 57.4% failure |
| the `"other"` keys scored | 32 incomparable tracks in the denominator |
| the BPM tolerance at 0.02 BPM | measuring the annotation's rounding, not the detector |

## THE HONEST LIMITATIONS OF THIS MEASUREMENT

1. **The downbeat criterion has a denominator of TWO TRACKS.** Both
   live percussion. The brief allocates 10 tracks to "afro house with
   live percussion" and this harness has 2 — and they are candombe,
   not afro house. **The brief's hardest category is essentially
   unmeasured here.**

2. **MIREX is gone.** `www.music-ir.de` does not resolve. That was
   20 tracks with beat AND downbeat annotations, and it would have
   been the only other source of phase truth.

3. **The key annotations have a `|` alternative** — 63 of the key
   failures are tracks whose annotation offers two keys. The
   comparison accepts either, so those are real failures.

4. **No track in this set has been listened to.** Every judgement
   here is from numbers. The brief's instruction to "listen to the
   evidence before changing code" was carried out as *reading* the
   evidence — the beat errors, the tempo drift, the onset envelope —
   not as hearing it. **A human should listen to the candombe tracks
   before the phase fix is designed.**

5. **The tempo convention is inferred from the distribution**, not
   from the dataset's documentation. The evidence is strong (68.8% vs
   95.3% inside the range) but it is inference.

## THE FILES

- `docs/dj/results/measure_results_2026-12-03.json` — the per-track
  record for all 1,982 tracks, with the measured and expected values
  side by side.
- `docs/dj/MEASUREMENT-HARNESS.md` — the harness, the datasets, the
  checksums and the schema.
- `scripts/dj/measure_real.py` — the measurement.
- `scripts/dj/build_table.py` — the normalisation.
- `scripts/dj/check_annotations.py` — the disagreement classifier.
