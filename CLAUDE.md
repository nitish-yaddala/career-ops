# Job Scan Portable - local career operations

This project is a candidate-configured job discovery and application-material
system. It prepares local work for human review. It never submits applications.

## Profile-aware execution

See `docs/PROFILES.md` and `docs/MASTER-RESUME.md`. Named candidates use private
`profiles/<id>/` workspaces. Execute tools using absolute engine paths and the
explicit `--profile <id>` selector or inherited workspace context; candidate-relative
paths below resolve in that workspace, shared skill paths in the engine. Existing
root commands remain legacy mode. Never substitute legacy facts for a selected
profile. For setup/onboard, `--workspace-profile <id>` selects the workspace while
the existing `--profile PATH` retains its profile-YAML import meaning.

Ask each candidate for their comprehensive master resume, extract and preserve
full detail, ask targeted completeness questions, and obtain factual confirmation
before generation. `data/intake.json` is the sole completeness authority; verify
its acceptance against the current master and writer view. Execute pending stage
task packets using canonical agents, acknowledge validated outputs, then resume
through the requested endpoint. Do not equate emitting a task with completing it.

## Readiness gate

Before any career action:

1. Run `node candidate-context.mjs --status --json`.
2. If setup is incomplete, direct the user to `npm run setup` or follow
   `modes/onboarding.md`.
3. Before evaluating a candidate, writing material, or rendering a document, run
   `node candidate-context.mjs --json`. Continue only when `ready` is `true`.
4. Read `cv.md`, `config/profile.yml`, `config/documents.yml`, the job description,
   and only the configured evidence or story sources needed for the task.

Never use sample identity, role, employer, metric, credential, eligibility, or
contact data as a fallback.

## Canonical system

- Candidate and path contract: `skills/resume/candidate-context.md`
- Full-time/contract workflow: `skills/resume/resume-workflow.md`
- Tailoring and XYZ/action-result rules: `skills/resume/resume-tailoring.md`
- Full-time layout: `skills/resume/resume-layout.md`
- Contract rules and layout:
  `skills/resume/resume-tailoring-contract-role.md` and
  `skills/resume/resume-layout-contract.md`
- Cover letters and application answers: `skills/resume/cover-letter.md` and
  `skills/resume/application-answers.md`
- End-to-end orchestration: `.claude/commands/pipeline.md`
- Discovery: `.claude/skills/job-scan/SKILL.md`
- Specialized execution: `.claude/agents/`

Mode and alias files are compatibility entry points, not competing policy.

## Routing

- Setup or incomplete status: use `modes/onboarding.md`.
- Job discovery: use `/job-scan`; `/scan` is a compatibility alias.
- One or more job descriptions: use `/pipeline`.
- Existing artifacts: use `/verify`.
- Interview preparation: use the configured interview agents.
- Candidate-local workflow recommendations: use `/self-learn`.

Security boards and security-specific writing are conditional. Use them only when
the confirmed profile, job description, or factual evidence indicates security
work. For every other profession, use that profession's real artifacts,
stakeholders, methods, and outcomes.

## Quality gates

- Do not invent facts, metrics, employers, dates, tools, credentials, eligibility,
  or experience.
- Preserve the canonical XYZ/action-result, ATS, keyword, selective-bolding,
  evidence-affinity, page-limit, contract Environment-line, and verification rules.
- Respect `config/documents.yml` artifact toggles and context-resolved paths.
- Full-time resumes are at most 2 pages. Contract submission resumes are 3-6 pages.
- Run the applicable content and visual verifiers. A failed required gate is a
  visible failure, not success.
- Keep failures isolated per role and report every artifact state in the canonical
  final table.

## Privacy and authority

Candidate data belongs only in the user layer defined by `DATA_CONTRACT.md`.
Never place it in shared prompts, templates, examples, or source code.

Do not collect portal credentials. Do not log in, accept terms, upload files,
submit applications, send messages, contact people, install hooks, schedule scans,
start services, or create recurring automation. The candidate reviews and performs
every external action.

Do not autonomously rewrite shared rules or code from observed outcomes. Shared
changes require an explicit current request and separate review.
