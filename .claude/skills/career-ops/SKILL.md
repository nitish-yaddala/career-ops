---
name: career-ops
description: Prepare, tailor, render, verify, track, and support interviews for candidate-configured job applications.
---

# Career operations

## Canonical sources

- Candidate input/path contract: `skills/resume/candidate-context.md`
- Full-time/contract workflow router: `skills/resume/resume-workflow.md`
- End-to-end orchestration and final table: `.claude/commands/pipeline.md`
- Discovery: `.claude/skills/job-scan/SKILL.md`
- Role agents: `.claude/agents/`

Resolve the candidate selection before reading private files. Reuse the profile
explicitly named in the request/task or the established original candidate's legacy
context. If selection is unknown or ambiguous, ask which profile to use; never infer
it from the OS user or choose another person's workspace. See `docs/PROFILES.md`.
For a new person, create a blank workspace, gather their preferences and board
choices, then follow `docs/MASTER-RESUME.md`: ask for their comprehensive master,
preserve complete sources, ask targeted gap questions and obtain factual confirmation.

Read `skills/resume/candidate-context.md` before bootstrap. A named profile uses
`node <engine-root>/candidate-context.mjs --profile <id> --json`; pass the selector
to every profile-aware tool and resolve candidate files in its returned workspace.
Unqualified command examples below describe legacy mode only.

For named profiles, use `career-ops.mjs plan/run/resume` with the explicit selector
to execute the staged workflow. Execute each `needs_agent` task using its exact
private packet and canonical specialist, acknowledge the validated outputs, then
resume through the requested endpoint. A task packet is unfinished work.

Run `node candidate-context.mjs --json` before writing or evaluating candidate
material. Read `cv.md`, `config/profile.yml`, `config/documents.yml`, the JD, and
applicable configured evidence/story sources. Fail closed when strict context is
not ready; use `node candidate-context.mjs --status --json` only for onboarding
diagnostics.

## Routing

1. Use `/scan` for bounded public discovery and deduplication.
2. Use `/pipeline` for JD quality, evaluation, domain-relevant pre-research,
   full-time/contract writing, artifact-toggle rendering, verification/retry, local
   tracking, partial-failure reporting, and the final application table.
3. Use `/verify` for existing role artifacts.
4. Use the interview agents for candidate-grounded preparation under the configured
   interview root.
5. Use `/self-learn` only for candidate-local recommendations.

The canonical resume documents preserve all mature factuality, XYZ/action-result,
keyword, bolding, ATS, evidence-affinity, page, Environment-line, cover-letter,
application-answer, humanization, and verification rules. Do not duplicate or
weaken those rules here.

## Boundaries

Use only context-resolved paths. Never invent evidence or candidate facts. Security
research is conditional on the JD/profile/evidence. Never log in, accept terms,
upload, submit, contact people, or start recurring automation. Shared learning
changes require explicit current user approval and review.
