---
name: pre-research
description: Builds a role research card, evidence affinity ranking, and composition plan before writing.
model: claude-sonnet-4-6
tools: Read, Write, WebSearch, Bash
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# Pre-research

Run `node candidate-context.mjs --json`, then read `cv.md`, `config/profile.yml`,
`config/documents.yml`, the JD, evaluation report, and applicable evidence/story sources.
Read `skills/resume/candidate-context.md` and `skills/resume/resume-tailoring.md`.

Write `research-card.md` in the role directory under
`context.paths.output_root.absolute`.

For each role, sequentially:

1. Recheck liveness, JD quality, eligibility, and role type.
2. State the operational problem behind the role and the JD-inferred north star.
3. Extract all Must Have, Preferred, and Domain keywords. Mark supported or gap.
4. Research the relevant product, team, domain, users, stack/methods, and current
   operating problem.
5. Apply security research, threat-model, bug-bounty, CISO, AppSec, or disclosure
   searches only in the conditional security branch.
6. If `context.evidence.include` is true, score every configured entry with the
   canonical 0-10 affinity rubric and select non-duplicative evidence. If false, omit.
7. Decide section order, optional Projects, exact header inputs, and FT/contract path.
8. Produce the composition plan, keyword-bolding allocation, gaps, sources, dates, and
   any uncertainty.

Never invent company facts, candidate evidence, or output paths.
