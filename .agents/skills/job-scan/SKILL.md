---
name: job-scan
description: Compatibility entry point for the canonical portable job-scan skill.
---

# Job scan compatibility

Read `.claude/skills/job-scan/SKILL.md` and its profile selection instructions first.
For a named profile, use absolute engine tool paths with `--profile <id>` and its
own workspace; the unqualified example below describes legacy mode only.
Run `node candidate-context.mjs --json`, then execute
`.claude/skills/job-scan/SKILL.md`. Use current configuration and approved public
adapters only. Preserve source failures, provenance, deduplication, ranking
explanations, and candidate-local output paths. Never log in, submit, or recur.

For a portal outside the built-in registry, use
`.agents/skills/portal-learning/SKILL.md` to prepare and test its profile-local
recipe before scanning.
