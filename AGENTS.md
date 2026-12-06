# Job Scan Portable for coding agents

Read `CLAUDE.md`; its readiness, candidate-context, quality, privacy, and
manual-submission rules apply to every agent runtime.

When a profile is selected, resolve all candidate inputs and writes in that
workspace. Run tools by absolute engine path with `--profile <id>` or the explicit
inherited workspace context. Shared policy paths resolve from the engine; never
look for another person's facts in the engine root. Execute private staged task
packets through acknowledgment and resume; `needs_agent` is unfinished work.

Use `.agents/skills/job-scan/SKILL.md` for discovery and
`.agents/skills/career-ops/SKILL.md` for the complete local workflow. Reuse the
canonical files under `skills/resume/` and `.claude/commands/pipeline.md`; do not
create parallel writing or verification policy.

Store candidate-specific facts only in the user layer from `DATA_CONTRACT.md`.
Never submit an application or create recurring automation.
