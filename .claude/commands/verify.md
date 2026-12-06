---
description: Verify generated application artifacts using canonical gates
argument-hint: "[role-directory]"
allowed-tools: Read, Write, Edit, Bash, Glob, Grep, Task
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# Verification compatibility command

Run `node candidate-context.mjs --json`; read the candidate sources required by
`skills/resume/candidate-context.md`; then execute the verification-and-retry stage
in `skills/resume/resume-workflow.md`.

Route confirmed full-time roles to `verifier-fixer-ft` and contract roles to
`verifier-fixer-contract`; otherwise use `verifier-fixer` to classify first. Verify
only configured artifacts in the context-resolved role directory. Report every
failure and never submit.
