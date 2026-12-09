# PROTECTED-CODE.md has moved

The frozen-code list now lives with the agent briefs, in one place:

```
docs/agents/PROTECTED-CODE.md     the Tier 1 / Tier 2 frozen lists
docs/agents/MAX-BRIEF.md          Max's standing daily brief
docs/agents/PREMIERA-BRIEF.md     Premiera's standing daily brief
```

**This file is a pointer, not a copy. The list at `docs/agents/PROTECTED-CODE.md`
is authoritative.** If this pointer and that file ever disagree, that file wins.

It moved here on 6 December 2026 so that the briefs and the frozen-code list
live together, and so the whole agent contract is reviewable in git history
rather than scattered across two machines. `CLAUDE.md` and several source
comments reference `PROTECTED-CODE.md`; this pointer keeps those references
resolving without editing them.

Three agents touch this repo — Nova, Max, GM and the Premiera agent — and
without one authoritative list in the repo, they overwrite each other.
