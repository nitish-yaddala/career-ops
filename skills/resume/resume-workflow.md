---
name: resume-workflow
description: Canonical router and end-to-end policy for full-time and contract application documents.
---

# Resume workflow

Use this file as the front door for every role evaluation or application-document
request. Detailed writing and layout rules live in the sibling canonical files.

## 0. Load candidate context

Follow `skills/resume/candidate-context.md`. Run
`node candidate-context.mjs --json`, require `ready: true`, then read `cv.md`,
`config/profile.yml`, `config/documents.yml`, the JD, and applicable evidence/story
sources. Do not use an embedded fallback.

Create the role directory under `context.paths.output_root.absolute`. Research,
Markdown, match matrices, and generated files stay in that directory. Generators and
verifiers always receive the directory path.

## 1. Eligibility and posting-quality gate

Evaluate the JD against the candidate's current profile. Never encode a universal
answer for work authorization, citizenship, sponsorship, clearance, location,
compensation, seniority, or employment type.

1. Extract the exact eligibility language from the JD.
2. Compare it with `context.targets.preferences`, `context.targets.location`,
   `context.targets.compensation`, and any explicit profile eligibility rules.
3. Classify each signal as compatible, incompatible, or unknown.
4. Hard stop only on a confirmed conflict. Flag unknowns for manual confirmation.
5. Do not turn silence in the JD into evidence of eligibility.
6. Recheck liveness and JD quality. Missing or very short content is a per-job failure,
   not permission to guess.

In a batch, block only the affected role and continue the others. Record the exact
reason without changing profile data.

## 2. Detect full-time versus contract

Use the complete JD, posting channel, and evaluation report.

| Full-time signals | Contract signals |
|---|---|
| annual salary, equity, benefits | hourly rate, bill rate, W2, C2C, 1099 |
| permanent employee, direct hire | assignment, engagement, contingent, temporary |
| open-ended employment | fixed duration or end date |
| direct company application | staffing agency, recruiter submission, VMS |

- Clear full-time evidence routes to the full-time path.
- Clear contract evidence routes to the contract path.
- Mixed or absent evidence stays `UNKNOWN`; do not silently choose.
- Lock the route per role. Mixed batches route each role independently.

## 3. Factuality and HONESTY_MODE

Factuality never turns off.

### Full-time

`HONESTY_MODE: STRICT`

- Every claim must trace to `cv.md` or confirmed candidate-local evidence.
- Missing JD terms remain gaps.
- Do not add unconfirmed tools, projects, responsibilities, metrics, or credentials.

### Contract

`HONESTY_MODE: CONFIRMED-BRIDGE`

- Employer names, titles, dates, education, credentials, metrics, deliverables, client
  scope, projects, and bullets remain evidence-backed and immutable.
- An exact JD term may be added to Summary, Skills, or an Environment line only after
  the candidate explicitly confirms working familiarity.
- A confirmed term does not authorize an invented bullet, project, engagement,
  deliverable, metric, or client story.
- Mark confirmed bridges in working notes and keep unsupported terms out.

Profile data may answer eligibility questions. It may not prove experience.

## 4. Canonical execution order

### Full-time path

1. Read `resume-tailoring.md`.
2. Build the evidence library and JD keyword map.
3. Complete research and the Match Matrix.
4. Write the FT resume.
5. Read `resume-layout.md`; enforce the 2-page maximum.
6. If `context.artifacts.cover_letter` is true, read `cover-letter.md` and write it.
7. If application questions exist, read `application-answers.md`.
8. Generate requested PDF/DOCX artifacts.
9. Run the FT verifier and cover-letter verifier when applicable.

### Contract path

Read all 3 files before writing:

1. `resume-tailoring.md`
2. `resume-tailoring-contract-role.md`
3. `resume-layout-contract.md`

Apply contract overrides from Phase 0 onward. The submission resume target is 3-6 pages,
uses Skills immediately after Summary, and requires an Environment line for every
engagement. Generate a cover letter only when the channel accepts one and the artifact
toggle is true.

## 5. Optional sections and configurable evidence

- Section choices derive from the JD, profile, CV content, and page budget.
- Include Projects only when supported, role-relevant, and stronger than the content it
  would displace. Never assume a fixed employer count or force a Projects section.
- If `context.evidence.include` is true, use the exact heading in
  `context.evidence.title`, read the configured source, and apply the affinity rules in
  `resume-tailoring.md`.
- If false, omit the evidence section. Writers and verifiers must not treat omission as
  a failure.
- Never invent evidence to fill an enabled section.

## 6. Domain branch

Infer the domain from the JD, target profile, CV, and configured evidence.

- Research the relevant product, team, operating environment, customer problem, and
  discipline-specific expectations.
- Apply security-only depth such as threat models, vulnerability classes, bug bounty,
  CISO contacts, security blogs, disclosure programs, and the conditional security
  playbooks only when the role/profile/evidence supports security.
- For other fields, use the same research depth with the relevant domain vocabulary,
  artifacts, stakeholders, quality signals, and configured evidence title.
- Never add a security section merely because the original system contained one.

## 7. Generation and verification loop

For each role:

1. Write `jd.md`, `research-card.md`, `match-matrix.md`, and requested candidate
   documents in the role directory.
2. Run the applicable generator with the role directory.
3. Run the applicable verifier with the role directory.
4. Apply mechanical fixes directly.
5. Retry a substantive writing failure once with the exact verifier findings.
6. If the retry fails, mark the role as a partial failure and continue the batch.
7. Never convert a missing artifact or failed verifier into success.

Full-time resumes: maximum 2 pages. Do not force 1 page when 2 pages are warranted.
Contract submission resumes: 3-6 pages. Government or fixed-template channels follow
their stated limit instead.

## 8. Completion and authority boundary

Update only the local tracker through its existing safe flow. Continue across per-job
fetch, evaluation, research, writing, generation, or verification failures, then report
each partial failure.

Always finish with local tables:

### Tailored applications

| # | Company | Role | Type | Evaluation | Artifacts | Verification | Apply URL | Status |
|---|---|---|---|---|---|---|---|---|

Include every processed role, including partial failures, with exact local status.

### Existing/master document applications

| # | Company | Role | Document source | Apply URL | Manual checks |
|---|---|---|---|---|---|

Populate this table only from candidate context, tracker state, or explicit task input.
Do not maintain a hardcoded company list.

The pipeline prepares local material only. It never logs into a portal, accepts terms,
submits an application, sends a message, changes an external account, or starts a
recurring scan. Final submission is always manual.
