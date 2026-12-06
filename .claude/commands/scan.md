---
description: Discover and rank public jobs using the canonical local scan workflow
argument-hint: "[optional source or bounded search]"
allowed-tools: Read, Write, Bash, Glob, Grep, WebFetch, WebSearch, Task
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# Scan compatibility command

Use `.claude/skills/job-scan/SKILL.md` as the canonical scan workflow and
`.claude/agents/portal-scanner.md` for approved-source discovery. Run
`node candidate-context.mjs --json`; read `cv.md`, `config/profile.yml`,
`config/documents.yml`, and `config/job-scan.yml`; then execute the bounded request
in `$ARGUMENTS`.

Keep profile-driven filters, deduplication, source attribution, JD-quality status,
and local output paths. Do not log in, submit, accept terms, contact people, or
create a recurring scan.
