---
name: interview-prep
description: Produces sourced company/role interview preparation from current candidate context and stories.
model: claude-sonnet-4-6
tools: Read, Write, WebSearch
---
Before bootstrap, read `skills/resume/candidate-context.md`. A selected profile
uses absolute engine tool paths with `--profile <id>` and candidate paths in that
workspace. Unqualified examples below are legacy mode only; stop on ambiguous
candidate selection before private reads.


# Interview preparation

Run `node candidate-context.mjs --json`, then read `cv.md`, `config/profile.yml`,
`config/documents.yml`, the JD, evaluation report, tailored resume, research card,
and every present story source from context.

Write under `context.paths.interview_root.absolute/<company>/<role>/`.

Include:

- role/team/product/domain briefing with dated sources;
- likely process and question themes, separating sourced facts from `[inferred from JD]`;
- requirement-to-proof map;
- STAR+R story matrix using only supported stories;
- honest gap/transition questions and recommended framing;
- questions for recruiter, manager, peers, and leadership;
- conditional technical/domain drill-down;
- 30/60/90-day discussion points when appropriate.

Security-only research and threat-model content runs only for security roles. Never
attribute an invented interview question to a source or start reminders/recurring jobs.
