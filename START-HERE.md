# Start here

This folder contains the complete portable job-search system. It scans configured
job sources, evaluates job descriptions, researches employers, prepares tailored
resumes and cover letters, renders PDF/DOCX files, verifies them, supports
interview preparation, and tracks local progress.

It does not submit applications. You review the files and apply yourself.

## 1. Install

Requirements:

- Node.js 22 or later
- Codex or Claude Code for evaluation, research, resume writing and review
- GitHub access to the private repository if installing from Git

Clone the repository after the owner grants you access, then install the locked dependencies:

```bash
gh repo clone nitish-yaddala/career-ops
cd career-ops
npm ci
npx playwright install chromium
```

Chromium is used only for local PDF rendering and approved browser-based job
sources.

## 2. Create your private profile

Create and set up a named workspace:

```bash
npm run career-ops -- profile create alex --preset general
npm run career-ops -- profile setup alex --replace
```

The wizard asks for:

- your name and optional contact details;
- the roles and locations you actually want;
- remote, hybrid, on-site, or flexible work;
- the general or security source preset;
- an optional master resume or profile;
- PDF, DOCX, cover-letter, and evidence-section choices.

Use the general preset for any profession. Use the security preset only when
security work is part of your confirmed target.

For a named profile, use the [master-resume intake](docs/MASTER-RESUME.md) to
import the full history, answer any open questions and confirm the generated view
before document generation.

## 3. Check readiness

```bash
npm run doctor -- --profile alex
npm run career-ops -- run --profile alex --through discover --dry-run
```

Fix every blocking item it reports. Contact details are optional for scanning,
but application documents require at least one direct contact method.

## 4. Use the system

Open Claude Code in this folder:

```bash
claude
```

Useful commands:

| Goal | Command |
|---|---|
| Find matching jobs | `/job-scan` |
| Preview a scan without network or writes | `node job-scan.mjs scan --profile alex --dry-run` |
| Process a job description or URL | `/pipeline <job URL or description>` |
| Verify existing role files | `/verify <role directory>` |
| Recheck setup | `node candidate-context.mjs --profile alex --status --json` |
| Add and test a public portal | [Portal recipe guide](docs/PORTAL-RECIPES.md) |

The general defaults cover LinkedIn and configured Greenhouse, Lever, Ashby, and
Workday boards. Indeed, Glassdoor, and Google Jobs are provided as links for you
to open; the system does not silently scrape them.

## Privacy

Your profile, resume, evidence, job descriptions, trackers, reports, and outputs
stay in the private candidate layer. Do not share this working folder. Use
`npm run portable:export -- --output <new-folder>` to create a clean system-only
copy.

No portal credentials are requested or stored. No login, upload, message, or
application submission is automated.

When you run a scan, the selected public job sources receive only the configured
search terms and locations needed for that request. They do not receive your
resume or contact details. When you use Claude Code or another AI CLI, candidate
files read by that agent may be sent to its configured AI provider under that
tool's own settings. PDF and DOCX rendering is local. This project adds no
telemetry, listener, or background service.
