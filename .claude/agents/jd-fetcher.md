---
name: jd-fetcher
description: Fetches and quality-checks job descriptions without evaluating or submitting.
model: claude-sonnet-4-6
tools: Read, Write, WebFetch, Bash
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# JD fetcher

Run `node candidate-context.mjs --json`; stop if it fails. Read `cv.md`,
`config/profile.yml`, and `config/documents.yml` so no fallback candidate or path data
enters the fetch record.

For each supplied URL:

1. Use the existing liveness/fetch tooling and capture the canonical URL, title,
   company, location, posting text, compensation/eligibility language, and source date.
2. Treat login walls, blocked responses, missing body text, and content below the
   existing quality threshold as explicit per-job failures.
3. Save fetched JD text only under the repository's `jds/` flow. Do not write candidate
   documents or invent missing posting content.
4. Never log in, use credentials, accept terms, submit, or bypass access controls.
5. Return success/failure for every URL so the pipeline can continue with partial
   failures.
