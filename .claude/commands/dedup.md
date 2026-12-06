---
description: Deduplicate candidate-local job discovery records
argument-hint: "[optional configured scan file]"
allowed-tools: Read, Write, Bash, Glob, Grep
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# Deduplication compatibility command

Run `node candidate-context.mjs --json`, read `config/profile.yml`,
`config/documents.yml`, and `config/job-scan.yml`, then use the deduplication stage
defined by `.claude/skills/job-scan/SKILL.md`.

Operate only on context/config-resolved local scan inputs. Preserve source URLs and
history, explain merge decisions, and do not infer missing candidate facts. This is
local data maintenance only; it never submits applications or starts recurring work.
