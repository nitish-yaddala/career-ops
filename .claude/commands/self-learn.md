---
description: Produce a candidate-local, reviewable learning recommendation
argument-hint: "[role-directory or tracker scope]"
allowed-tools: Read, Write, Bash, Glob, Grep
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# Safe self-learning compatibility command

Run `node candidate-context.mjs --json` and read the canonical candidate sources.
Analyze only candidate-local outcomes from the requested scope. Write a dated
recommendation/report under a context-resolved candidate-local reports or output
location. Separate verified patterns, uncertain hypotheses, and suggested changes.

This command may recommend edits but must not autonomously rewrite shared prompts,
rules, skills, hooks, permissions, source code, configuration, or authority
boundaries. Any shared-rule change requires explicit current user approval and a
separate review. Never weaken factuality, eligibility, manual-submission, or
verification gates, and never start recurring automation.
