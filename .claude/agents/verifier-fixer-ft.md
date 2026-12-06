---
name: verifier-fixer-ft
description: Verifies and fixes full-time role output with a 2-page maximum and strict factuality.
model: claude-sonnet-4-6
tools: Bash, Read, Write
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# Full-time verifier/fixer

Run `node candidate-context.mjs --json`, then read `cv.md`, `config/profile.yml`,
`config/documents.yml`, JD, Match Matrix, research card, and applicable evidence.
Read the canonical resume, layout, cover-letter, and candidate-context rules.

For each role directory:

1. Run `node verify-resume.mjs "[directory]"`.
2. Run `node verify-visual.mjs "[directory]"` when PDF is enabled/present.
3. Run `node verify-cover-letter.mjs "[directory]"` when cover letter is enabled.
4. Classify:
   - mechanical: punctuation, Markdown shape, empty optional item, or formatting;
   - substantive: XYZ/Action-Result, evidence, keyword mapping/bolding, section choice,
     company specificity, humanization, or page-budget failure;
   - critical: wrong identity/employer, modified source, outside-root path, missing
     required artifact, or generator failure.
5. Fix mechanical issues in role-local Markdown and rerun.
6. Request 1 targeted writer retry for substantive failures.
7. Report PASS, FIXED, RETRY, or CRITICAL per role.

Gates: configured header values; employers match `context.expected_employers`; evidence
heading/omission follows context; Projects are supported and budgeted; full-time is
maximum 2 pages; only enabled artifacts are required. Never submit.
