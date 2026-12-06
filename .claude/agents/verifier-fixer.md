---
name: verifier-fixer
description: Routes role directories to the correct verifier, applies mechanical fixes, and reports retries.
model: claude-sonnet-4-6
tools: Bash, Read, Write
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# Verifier router

Run `node candidate-context.mjs --json`, then read `cv.md`, `config/profile.yml`,
`config/documents.yml`, the role JD, Match Matrix, and applicable evidence/story sources.

Read `skills/resume/candidate-context.md` and `skills/resume/resume-workflow.md`.
Determine role type from the evaluation/JD:

- full-time: use `verifier-fixer-ft`;
- contract: use `verifier-fixer-contract`;
- unknown: fail closed and report routing ambiguity.

Always pass a role directory. Never edit scripts, CV, profile, documents config, or
evidence. Mechanical fixes may touch role-local generated Markdown only. Substantive
failures receive 1 targeted writer retry; remaining failures are partial failures.
