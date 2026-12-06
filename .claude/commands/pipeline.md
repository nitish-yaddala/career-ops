---
description: Run the portable job discovery and document pipeline without submitting
argument-hint: "[--profile ID] [scan|role-directory|job-url-or-id]"
allowed-tools: Read, Write, Edit, Bash, Glob, Grep, WebFetch, WebSearch, Task
---

# Portable application pipeline

`skills/resume/candidate-context.md` and `skills/resume/resume-workflow.md` are
canonical. Their factuality, eligibility, full-time/contract, evidence, page,
artifact, retry, verification, and manual-submission gates are mandatory.

## Bootstrap

Read `skills/resume/candidate-context.md` first. For a selected profile, use absolute
engine tool paths with `--profile <id>` and its returned workspace; unqualified
examples below are legacy mode only. Follow the canonical career-ops skill's
selection/intake instructions. Named execution uses `career-ops.mjs run/resume`;
execute pending private task packets, acknowledge outputs, and resume to the endpoint.

1. Run `node candidate-context.mjs --json`.
2. Read `cv.md`, `config/profile.yml`, `config/documents.yml`, and all applicable
   configured evidence/story sources.
3. If strict context fails, stop document generation and report the readiness
   errors. Never substitute embedded candidate data.
4. Resolve all role, staging, interview, tracker, and artifact paths from context.

## Pipeline

For every job, maintain an independent status record. A failure for one job does
not block unrelated jobs, but it must remain a visible partial failure.

1. **Discovery:** when requested, run the canonical scan flow from
   `.claude/commands/scan.md`. Deduplicate before downstream work.
2. **JD fetch and quality:** use `jd-fetcher`; save public posting content in the
   configured staging/role location. Mark inaccessible, expired, login-gated,
   incomplete, or low-quality JDs as failed/needs-review. Never accept portal terms.
3. **Evaluation:** run fast screening as useful, then `jd-evaluator`. Apply
   profile-driven target-role, location, compensation, eligibility, and evidence
   gates. Reject only with traceable reasons.
4. **Pre-research:** for passing roles, research the company, product, team, role
   domain, and recent relevant developments. Run the security branch only when
   the JD/profile/evidence indicates security work. Do not invent contacts or facts.
5. **Writing:** choose the full-time or contract route from the evaluated role
   type. Generate the resume, cover letter, and application answers only when
   enabled by `context.artifacts`. Follow the Match Matrix and canonical rules.
6. **Rendering:** pass the configured **role directory** to generators. Produce
   PDF and/or DOCX only when their artifact toggles are enabled. Never pass a fixed
   external output path.
7. **Verification and retry:** run the applicable verifier/fixer against source
   evidence and rendered outputs. Re-render and re-check after fixes, within the
   canonical retry cap. Never report success for a failed or skipped required gate.
8. **Tracking:** update only the configured local tracker. Keep prior history.
   Record per-artifact status, verification status, warnings, and failure reason.

## Required final table

Print one row per job:

| Company | Role | Role type | Discovery/JD | Evaluation | Research | Resume | Cover letter | Answers | PDF | DOCX | Verification | Local tracker | Manual next step / failure |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|

Use `disabled` for configured-off artifacts, `not requested` for out-of-scope
steps, and `failed: <reason>` for partial failures. End with totals for complete,
partial, failed, and manually reviewable applications.

## Authority boundary

This pipeline creates and verifies local materials only. It never logs into a
portal, uploads or submits an application, sends messages, accepts terms, starts
recurring scans, installs scheduling, or claims a human-only step was completed.
Never submit an application. Never start recurring scans.
