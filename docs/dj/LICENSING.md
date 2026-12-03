# LICENSING - READ BEFORE WRITING ANY PRODUCTION CODE

## THE BLOCKING ISSUE

Three of the four core libraries named in the brief are not free for
commercial use:

| Library | Used for | Licence | What it means here |
|---|---|---|---|
| **madmom** | beat and downbeat tracking | source BSD, but the **pre-trained models are CC BY-NC-SA 4.0**, and the authors ask to be contacted for commercial products | the models are the useful part. **not usable commercially as-is** |
| **Essentia** | key detection, energy features | **AGPLv3**, commercial licence available from UPF | AGPL reaches a **hosted web service**, not just distributed software. Using it as-is would oblige us to publish our source |
| **Essentia models** | key, tempo | **CC BY-NC-ND 4.0** | non-commercial |
| **rubberband** | time-stretch | **GPL**, commercial licence sold separately | same copyleft problem; verify before use |
| **Demucs** | stem separation | code is MIT | the code is clear. The status of the pre-trained weights is less so - earlier releases described them as for research, the current model card says MIT. **Confirm in writing.** |

## THE INSTRUCTION

The brief says, before the analysis pipeline:

> madmom and Essentia are both named below, and neither is free for
> commercial use. See the Licensing boundaries section. **Do not write
> production code against either** until Shareef has a commercial licence
> in hand or has chosen a replacement.

## WHAT THIS MEANS FOR THE CODE IN THIS BRANCH

**The existing analysis code is NON-PRODUCTION.** It was written before
the licensing note was added to the brief, and it is written against
madmom and Essentia. It stays in the repository as the **measurement
harness** that established the beatgrid behaviour - that work is real,
and the findings are real - but it is NOT the code that will ship.

It is kept because:

1. The three findings it produced are **algorithm-level findings, not
   library findings**. They hold whatever detector is used:
   - the median inter-beat interval is the wrong tempo estimator
     against a 10 ms-quantised beat grid
   - a detector's bar numbering is a phase decision and can be one beat
     out even when its beat tracking is accurate to 14 ms
   - the grid must be anchored on the first beat, or the bar phase
     computed from the grid index is arbitrary
2. When the replacement library is chosen, these findings are the
   acceptance criteria for it. The replacement must pass the same
   harness.
3. Deleting the measurements would destroy the evidence and make the
   next attempt start from zero.

## HOW THE CODE IS MARKED

`scripts/dj/engine/analysis.py` is a **reference implementation for the
measurement harness**. It is not imported by any application code.

**The only parts that are library-specific are:**

| Function | Library | Licence status |
|---|---|---|
| `track_beats_and_downbeats()` | madmom | **BLOCKED** - CC BY-NC-SA models |
| `detect_key()` | Essentia | **BLOCKED** - AGPLv3 + CC BY-NC-ND models |

Everything else - the tempo estimator, the octave correction, the grid
fit, the phase resolution, the energy profile, the loudness measurement
- is **our own code** and is licence-clean.

## THE REPLACEMENT CONTRACT

When Shareef chooses, the replacement must implement the same
interface, so nothing above it changes:

```python
def track_beats_and_downbeats(mono, sample_rate) -> (beat_times_s, downbeat_times_s)
def detect_key(path) -> KeyInfo
```

A candidate replacement is judged by:

1. Passing `scripts/dj/run_beatgrid_gate.py` on the 40-track set at the
   brief's threshold: downbeat within 15 ms, BPM exact, 38 of 40, with
   the two failures only in the variable-tempo category.
2. Being permissively licensed, with the **model weights** explicitly
   covered - not just the source.
3. Not being AGPL, or being used in a way that does not trigger the
   AGPL (a question for the licence holder, not for us).

## WHAT MUST NOT HAPPEN

- Do **not** ship the madmom-based or Essentia-based code to production.
- Do **not** wire either library into anything that runs on
  bahrainnights.com.
- Do **not** pick a replacement on your own. Every candidate has its own
  licence, and the point of the licensing section is that the obvious
  choices are encumbered.
- Do **not** treat "the code is BSD/MIT" as sufficient - the models are
  the useful part and they carry their own terms.

## THE TWO ROUTES, PER THE BRIEF

1. **Buy the commercial licences.** UPF for Essentia and JKU for madmom
   are university technology-transfer offices. They license this
   routinely and to a small company the quotes are usually modest.
   **This is almost certainly the right route.** Email both this week -
   phase one cannot start without an answer.
2. **Restrict to permissively-licensed libraries.** Possible, but beat
   tracking alone is easy and **downbeat tracking is the hard part**,
   which is exactly where the restricted libraries are strongest. This
   route means weaker detection or training a model, and weak downbeat
   detection fails the phase-one gate.
