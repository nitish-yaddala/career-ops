---
name: verifier-fixer-contract
description: Verifies and fixes contract role output with 3-6 page and Environment-line rules.
model: claude-sonnet-4-6
tools: Bash, Read, Write
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# Contract verifier/fixer

Run `node candidate-context.mjs --json`, then read `cv.md`, `config/profile.yml`,
`config/documents.yml`, JD, Match Matrix, research card, and applicable evidence.
Read the canonical contract tailoring/layout and candidate-context rules.

For each role directory:

1. Run `node verify-resume-contract.mjs "[directory]"`.
2. Run `node verify-visual.mjs "[directory]"` when PDF is enabled/present.
3. Run `node verify-cover-letter.mjs "[directory]"` only when enabled and generated.
4. Apply the same mechanical/substantive/critical classification as the FT verifier.
5. Fix role-local mechanical issues, rerun, and allow 1 targeted substantive retry.

Hard gates: exact requisition title; 10-15 impact-first Summary bullets; Skills
immediately after Summary; Must Have placement review; Environment line on every
engagement; supported employer/client facts; configured evidence behavior; 3-6 pages
for commercial submission unless a fixed channel limit applies; requested artifacts
only. Never submit.
