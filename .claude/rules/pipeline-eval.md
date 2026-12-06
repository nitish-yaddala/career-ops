---
paths:
  - "data/pipeline.md"
---

# Pipeline Evaluation Rules (auto-loaded)

These rules apply whenever reading or editing data/pipeline.md.

Run `node candidate-context.mjs --json` first and follow
`.claude/commands/pipeline.md`. Use only the configured private tracker and
candidate sources. Never submit applications or start recurring automation.

## Dedup is Always First
Before processing ANY [ ] entries for evaluation, dedup must run:
```bash
node dedup-pipeline.mjs --apply
```
Only `- [ ]` entries that survive dedup are genuine new roles.
Never evaluate `- [~]` entries.

## Wave Model
- Max 3 roles per generation wave
- Evaluation (Phase 1) processes all [ ] entries at once before any generation starts
- Never start Wave N+1 until Wave N verifies with 0 failures
- Keep failures visible per role; do not turn a partial wave into success

## Entry Status Key
- `- [ ]` Fresh, not yet fetched
- `- [~]` Already seen (deduped out)
- `- [→]` Evaluated HOT or WARM, ready for generation
- `- [x]` Generated and delivered
- `- [!]` Fetch failed (inaccessible URL)
