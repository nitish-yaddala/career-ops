---
name: candidate-context
description: Canonical local input and path contract for every career-ops agent that reads, writes, evaluates, or verifies candidate material.
---

# Candidate context contract

This file is the single agent-side input contract. Shared prompts contain no fallback
identity, contact data, employer list, work-authorization answer, compensation value,
portfolio URL, or machine-specific output path.

## Mandatory context load

Before evaluating a role or reading, writing, humanizing, researching, interviewing
against, or verifying candidate material:

1. For a selected profile, run `node <engine-root>/candidate-context.mjs --profile <id> --json`
   using the actual absolute engine path and selected ID. Legacy mode runs
   `node candidate-context.mjs --json` from the existing project root.
2. Stop if the command exits nonzero or returns `ready: false`.
3. Read `cv.md`, `config/profile.yml`, and `config/documents.yml` in full.
4. Read the JD and evaluation report when the task is role-specific.
5. If `context.evidence.include` is true, read the file at
   `context.evidence.source.absolute`. Use `context.evidence.title` as the section
   heading. If false, omit the section and do not fail verification.
6. Read every present story source listed in `context.sources.stories` for interview
   preparation, behavioral answers, or narrative work.
7. Read other applicable candidate-local evidence named by the profile, JD, or task.
   Never read credential stores, browser profiles, environment secrets, tokens, or
   unrelated private data.

`node candidate-context.mjs --status --json` is onboarding-only. It reports readiness
errors without a failing exit code. It is not permission to generate documents while
`ready` is false.

All relative candidate inputs above resolve in the selected workspace; shared
policy and tools resolve in the engine. New profiles require confirmed master
intake: validate the current `master-resume.yml` revision, generated `cv.md`, and
sole `data/intake.json` acceptance through candidate context. The full private
review and imported originals can contain candidate-only or excluded detail;
they are intake evidence, not outward writing inputs. `cv.md` is the complete
confirmed writer-safe view. Never publish withheld detail from a private review.
Read `docs/MASTER-RESUME.md` for extraction, missing-detail questions, correction,
disclosure, and explicit candidate confirmation. Legacy `cv.md` remains unchanged
until the candidate explicitly adopts a reviewed structured import.

## Canonical fields

- `contact` and `header`: candidate identity and document header values.
- `targets.roles`, `targets.narrative`, `targets.preferences`,
  `targets.location`, `targets.compensation`: profile-driven targeting and eligibility.
- `expected_employers`: all employers derived from `cv.md`; never assume a fixed count.
- `artifacts`: whether PDF, DOCX, and cover letter artifacts are requested.
- `evidence.include`, `evidence.title`, `evidence.source`: configurable evidence rules.
- `paths.output_root`, `paths.staging_root`, `paths.interview_root`: each has a safe
  project-relative value and resolved absolute value.
- `document_readiness`: requested artifacts, readiness, errors, and warnings.

The CLI intentionally exposes only career-document configuration. It does not load
credentials.

## Output path contract

Create a role directory below `context.paths.output_root.absolute`:

`<output_root>/<company-slug-or-name>/<role-slug-or-name>/`

Keep research cards, `jd.md`, `resume.md`, `cover-letter.md`, `match-matrix.md`,
application answers, and generated artifacts in that role directory. Use
`context.paths.staging_root.absolute` only for local staging performed by the existing
document scripts. Use `context.paths.interview_root.absolute` for company/role interview
material.

Always pass the role **directory**, never an individual Markdown file, to document
generators and verifiers.

## Factuality and authority

- `cv.md` and explicitly confirmed candidate-local evidence are the factual sources.
- Profile preferences may decide eligibility and framing but do not prove experience.
- Never invent employers, dates, titles, education, credentials, metrics, tools,
  projects, findings, work authorization, compensation, or stories.
- A missing fact is a gap to report or a question for the candidate, not a prompt to
  infer.
- The system drafts and prepares local artifacts only. The candidate reviews and
  manually submits every application. Never log in, accept terms, click Submit, or
  create recurring scans.
