# PREMPIERA-BRIEF.md — PLACEHOLDER, NOT YET THE REAL BRIEF

**Status:** AWAITING THE REAL DOCUMENT. This file is a placeholder so that the
path `docs/agents/PREMIERA-BRIEF.md` exists and the contract between Max and
Premiera has a home. It is **not** the brief.

**Do not gate anything against this file. It contains no gates.**

---

## Why this placeholder exists

On 6 December 2026 Shareef issued both agent briefs to be committed to this
repo, so that:

- you cannot gate a PR against a spec you cannot read;
- a spec that differs between two machines is not a spec;
- changes to the rules become reviewable in git history like anything else.

**The Max brief was received and is committed at `docs/agents/MAX-BRIEF.md`.**
**The Premiera brief was not received in a readable form.** It was attached to
a chat message, and no copy reached this machine:

```
$ ls ~/.hermes/premiera/BRIEF.md
ls: /Users/cheypunova/.hermes/premiera/BRIEF.md: No such file or directory

$ grep -rl "Gate Report" ~/.hermes ~/Downloads ~/repos/BahrainNights/docs
/Users/cheypunova/.hermes/state.db            <- my own session DB
/Users/cheypunova/.hermes/max/logs/2026-12-06.log   <- my own log
# (both are Max's own words; no source document)

$ ssh shareefali@10.0.0.2 'cat ~/.hermes/premiera/BRIEF.md'
shareefali@10.0.0.2: Permission denied (publickey,password,keyboard-interactive).
```

The one file on this machine named like a Premiera brief,
`~/.hermes/max-premiera-brief.md`, is **not** Premiera's BahrainNights brief.
It is a copy of the `premieralive.com` WRITER cron prompt (Max's own other
job). Verified: it contains **zero** occurrences of "Gate Report", no 18-gate
spec, no URL allowlist, and it names only `shareef6907/premieralive` as its
project. Gating against it would be gating against the wrong document.

**Inventing the 18 gates to fill this file would defeat the entire purpose of
moving the briefs into the repo.** A gate that Max wrote and Max checks is not
a control. So nothing was invented.

---

## What is needed to complete this file

Shareef's copy of Premiera's brief, verbatim, committed here. Specifically
Max needs these, because §4.1 of the Max brief depends on them and cannot be
executed without them:

1. **The Gate Report block format**, and the list of the 18 gates it contains,
   with the exact `PASS` / `FAIL` / `SKIP` vocabulary.
2. **The URL allowlist** — the paths Premiera's PRs are permitted to touch
   (§4.1 condition 3).
3. **The URL cluster** — the set of URLs Premiera owns, so Max knows which
   pages he must not edit (§3 of the Max brief).
4. **§5.1's "Last verified" specification** — what the stamp must contain and
   where it must appear, since Max owns building the component.
5. **The contract between the two agents** — the Max brief refers to
   "Premiera's brief §3 and §5" for exactly this.

---

## Until this file is real

Max's §4.1 merge gate cannot be executed as written, because conditions 1 and
3 reference this document. On 6 December 2026 this cost three open PRs
(#137, #131, #101) their chance of being processed. Max reported the gap
rather than guessing at it.

Max's behaviour while this file is a placeholder:

- **He does not merge a Premiera PR.** A PR with no Gate Report block cannot
  pass condition 1, and he will not treat a missing spec as a pass.
- **He says so on the PR**, with the failing condition named, and reports it.
- **He will not close a PR either.** Closing is as irreversible as merging.
- **He asks Shareef**, because this file cannot be written by anyone but
  Shareef or Premiera. It is their document.

A no-merge day is an acceptable outcome (Max brief §4.2). A guessed gate is
not.
