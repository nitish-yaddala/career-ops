# Legacy mode compatibility

Mode files are compatibility entry points, not policy sources.

Always bootstrap with `node candidate-context.mjs --json` and
`skills/resume/candidate-context.md`. The canonical writing and verification policy
is `skills/resume/resume-workflow.md`; the canonical end-to-end orchestration is
`.claude/commands/pipeline.md`; canonical discovery is
`.claude/skills/job-scan/SKILL.md`.

Use context-resolved paths and artifact toggles. Preserve factuality, conditional
evidence/security behavior, partial-failure reporting, verification, and manual
submission. Never log in, accept terms, submit, or start recurring automation.
