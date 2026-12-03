# THE MEASUREMENT HARNESS

## WHAT THIS IS

The harness that measures the analyser against the FREE ANNOTATED
DATASETS, on real released dance music.

It is not the product. It is the instrument that tells us whether the
product is any good, and it is deliberately built so that it can
disagree with us.

## THE DATASETS

| Dataset | Source | Audio | Truth |
|---|---|---|---|
| GiantSteps+ EDM Key | Zenodo 1095691 | 855,761,126 bytes, 600 excerpts | key, BPM, genre |
| Beatport EDM Key | Zenodo 1101082 | 2,127,891,180 bytes, 1,486 excerpts | key, BPM, genre |
| GiantSteps Tempo | github.com/GiantSteps/giantsteps-tempo-dataset | 664 excerpts via `audio_dl.sh` | BPM, genre |
| Candombe | the `carat` toolbox, `mrocamora/carat` | 2 WAV recordings | beats AND downbeats |
| MIREX downbeats | music-ir.de | **FAILED** | — |

Every download was verified against the checksum the source
publishes:

```
giantsteps_plus.xlsx          130325  79ac74fe9d192514da1ffd686226c77b
giantsteps_plus_keys.zip      168382  775b7d17e009f5818544cf505b6a96fd
giantsteps_plus_metadata.zip  654265  54181e0f34c35d9720439750d0b08091
giantsteps_plus_audio.zip    855761126  8ec9ade888d5a88ce435d7fda031929b
beatport_edm_keys.zip         380107  939abc05f36121badfac4087241ac172
beatport_edm_metadata.zip     921083  bb3e3ac1fe5dee7600ef2814accdf8f8
beatport_edm_key_dataset.xlsx 148165  fbd16ee3ff89b07db48267b8fe61554c
beatport_edm_audio.zip      2127891180  f490ee6c23578482d6fcfa11b82636a1
giantsteps_tempo.zip          2299023  (the GitHub master archive)
carat.zip                    60615003  (the GitHub master archive)
```

**MIREX failed and was not worked around.** `www.music-ir.de` no
longer resolves — the host is gone. The task says to report it and
move on, and that is what happened. The consequences are stated in
"WHAT THE DATA DOES NOT COVER".

**`audio_dl.sh` works.** The brief warned it might not. The JKU
backup URL is alive and every one of the 664 files matched its
published MD5:

```
=== THE GIANTSTEPS TEMPO AUDIO ===
  tried            : 664
  downloaded, ok   : 664
  checksum mismatch: 0
  unreachable      : 0
```

**Candombe is not in a release.** The brief says "check whether audio
is in the release". The answer is no — the annotations and the audio
live in the `carat` toolbox's example data, and that is where they
were taken from.

## THE SCHEMA

One schema for every dataset, and `null` is load-bearing:

```
track_id, source_dataset, path, duration_s, sample_rate,
truth_bpm | null, truth_key | null, truth_downbeat_s | null,
truth_beats[] | null, category
```

A key dataset carries NO downbeat truth. A track whose
`truth_downbeat_s` is null is **excluded from the phase scoring
entirely** — not scored as passing, not scored at all.

The distinction that matters:

- `truth_downbeat_s = null` — we do not know
- `truth_downbeat_s = 0.0` — we know, and it is at zero

## THE TEMPO CONVENTION

The brief warns that the convention differs between datasets. It does,
and the difference is large:

```
the annotated tempos inside 85-155:
  beatport_edm_key        738 of 774   (95.3%)
  giantsteps_plus_edm_key  507 of 527   (96.2%)
  giantsteps_tempo         457 of 664   (68.8%)
```

The GiantSteps **Tempo** set annotates the RAW tempo, 53 to 200. The
two Beatport-derived sets annotate in the 85–155 range a DJ would tap.

So a GiantSteps Tempo annotation of 175 means the track moves at 175
BPM, and a detector reporting 87.5 is hearing the half-time of it —
which is what the audio sounds like, because that is how it is mixed.

The truth is normalised to the 85–155 range by halving or doubling,
and **what was done is recorded on each track**, so nothing is hidden.

## THE BEATPORT EXCERPTS

The audio is a two-minute preview cut from mid-track. The metadata
records the preview's offset in the full track, and it is kept in the
track's `extra` fields.

The consequence for the phase test: the preview's first downbeat is a
**mid-track bar line**, not the song's first downbeat. It is a valid
downbeat for measuring phase, because the bar structure inside the
preview is intact — but it says nothing about the song's musical
structure.

## THE MP3 DECODER OFFSET

MP3 encoding adds a decoder delay at the start, typically around 26ms
at 44.1kHz. If the annotators decoded with a different decoder, every
timestamp is offset by roughly twice the entire 15ms gate, uniformly,
across the whole dataset — and that looks exactly like a catastrophic
detection failure.

**Measured, not assumed.** The first onset in the decoded MP3s
clusters at 0.012 to 0.035 seconds, with a median of 0.035s for the
GiantSteps+ set. That is the decoder delay.

**And the finding that matters for this harness:**

> The two datasets with the MP3s carry KEY and BPM only — no downbeat
> or beat annotations for their audio. The downbeat criterion can
> only be measured on the candombe tracks, which are **WAV**.

So there is **no MP3 decoder delay in the phase measurement at all**.
The decoder trap cannot explain a phase failure here, which means a
phase failure here **is** a phase failure.

The offset is reported, never silently subtracted.

## THE ACCOUNTING

A row either meets the criterion or it does not.

- A known, diagnosed, accepted failure is **still a failure**, is
  counted in the failed total, and does **not** inflate the pass count.
- No "PASS (variable)". The status is `FAIL-known` with the reason.
- `n tested` never includes tracks that lack truth for that criterion.

## WHAT THE DATA DOES NOT COVER

**This is the most important limitation, and it is a data limitation,
not a code one.**

- **Downbeat phase: 2 tracks.** Only MIREX and candombe carry
  downbeat annotations, and MIREX's host is gone. So the hardest
  criterion, and the one the brief says is most likely to fail, has a
  denominator of **two tracks** — both of them live percussion.
- **The afro house with live percussion category: 2 tracks.** The
  brief allocates 10. Candombe is the closest free proxy and it is
  two recordings.
- **Key: 1,316 tracks**, but only from the two Beatport-derived sets.
- **BPM: 1,967 tracks.**

So the harness is strong on tempo and key and **almost empty on
phase**, which is the criterion that matters most.

## RUNNING IT

```
bash scripts/dj/download_datasets.sh annotations
bash scripts/dj/download_datasets.sh audio
bash scripts/dj/download_other_datasets.sh
bash scripts/dj/download_giantsteps_tempo_audio.sh

.venv-aidj/bin/python scripts/dj/build_table.py
.venv-aidj/bin/python scripts/dj/measure_real_parallel.py --workers 20
.venv-aidj/bin/python scripts/dj/report_results.py
.venv-aidj/bin/python scripts/dj/check_annotations.py
.venv-aidj/bin/python scripts/dj/explain_bpm_failures.py
.venv-aidj/bin/python scripts/dj/octave_failures.py
```

The datasets live in `~/dj-datasets` by default, or wherever
`DJ_DATASET_DIR` points. They are NOT in the repository — they are
several gigabytes of copyrighted audio used locally for measurement,
never redistributed and never shipped.

## THE LICENSING BLOCK STANDS

This is the **measurement harness**, not shipping code. madmom and
Essentia are used here to measure against. The analysis code carries
the non-production marking and `docs/dj/LICENSING.md` has the
replacement contract.
