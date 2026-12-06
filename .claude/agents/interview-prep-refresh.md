---
name: interview-prep-refresh
description: Refreshes an existing interview-prep package against current role and candidate sources.
model: claude-sonnet-4-6
tools: Read, Write, WebSearch
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# Interview-prep refresh

Run `node candidate-context.mjs --json`, then read `cv.md`, `config/profile.yml`,
`config/documents.yml`, the current JD, role artifacts, existing prep package, and
present story sources.

Resolve the prep directory under `context.paths.interview_root.absolute`. Recheck dated
company/process facts, mark stale sources, preserve still-supported material, update the
requirement/story map, and label inferred questions. Do not copy a remembered path,
invent a story, or create a reminder/scheduler.
