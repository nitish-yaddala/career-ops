---
description: Compatibility wrapper for running one bounded pipeline wave
argument-hint: "<pipeline phase or role directories>"
allowed-tools: Read, Write, Edit, Bash, Glob, Grep, WebFetch, WebSearch, Task
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# Wave compatibility command

Use `.claude/commands/pipeline.md` as the canonical pipeline and
`skills/resume/resume-workflow.md` as the canonical writing/verification policy.
Run only the phase or role directories named in `$ARGUMENTS`.

Bootstrap with `node candidate-context.mjs --json` and the required candidate
sources. Preserve per-role isolation, artifact toggles, verification gates, partial
failure reporting, and the final status table. Do not submit or perform portal login.
