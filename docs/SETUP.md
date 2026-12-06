# Setup Guide

## Prerequisites

- [Claude Code](https://claude.ai/code) installed and configured
- Node.js 22 or later (for PDF generation and utility scripts)
- (Optional) Go 1.21+ (for the dashboard TUI)

## Quick Start

### 1. Extract and install

```bash
cd job-scan-portable
npm ci
npx playwright install chromium
```

Use the clean portable ZIP or an export created by `portable-export.mjs`. Do
not begin from another candidate's working directory.

### 2. Run guided setup

```bash
npm run setup
```

The plain-English prompts collect the candidate name, target roles and
locations, work mode, general/security scan preset, optional contact fields,
resume/profile imports, and local document choices. It never asks for portal
credentials and never submits applications.

For a deterministic non-interactive run:

```bash
npm run setup -- --non-interactive \
  --name "Candidate Name" \
  --roles "Primary Role,Adjacent Role" \
  --locations "Target City, Region;Remote" \
  --work-mode flexible \
  --preset general
```

Existing core private files are never overwritten unless `--replace` is
explicitly supplied. Review those files before using that option.

Separate locations with semicolons when a location itself contains a comma.

Low-level non-interactive initialization remains available:

```bash
npm run onboard -- init --preset general
npm run onboard -- init --resume "/path/to/master-resume.pdf"
npm run onboard -- init --profile "/path/to/profile.yml"
npm run onboard -- init --portals "/path/to/portals.yml"
```

Onboarding creates `config/documents.yml`, the evidence and story-bank
foundations, and the selected job-scan preset when missing. Markdown and text
resumes become `cv.md`. PDF/DOC/DOCX/RTF/ODT files are copied to `inputs/`;
text extraction is still required and must not invent facts.

### 3. Complete any remaining factual work

Open Claude Code:

```bash
claude
```

If the imported resume was PDF/DOC/DOCX/RTF/ODT, ask the agent to extract its
text into `cv.md`, review the summary, and confirm every fact. The agent will:

- summarize the supplied resume for correction;
- confirm target roles, seniority, locations, work authorization, employment
  types, deal-breakers, and compensation preferences;
- complete or confirm `config/profile.yml`, `config/documents.yml`, and
  `modes/_profile.md`;
- configure broad job sources and any approved specialist portals;
- create private `config/job-scan.yml` from the confirmed preset.

Broad defaults are LinkedIn, Indeed, Glassdoor, general web job discovery, direct company
pages, Greenhouse, Lever, Ashby, and Workday. Remote and specialist boards are
opt-in.

LinkedIn and configured ATS boards have automated adapters. Indeed, Glassdoor,
and Google Jobs are generated as user-opened links. Use the `security` preset
only for a confirmed security search.

`config/profile.yml` remains the private factual candidate/search profile.
`config/documents.yml` contains only local output and presentation choices.
Shared writing, XYZ bullet, layout, evidence, and verification rules stay in
the system layer.

Email and phone are optional for scanning. If PDF, DOCX, or cover-letter
artifacts are enabled, add at least one direct contact method before generating
them; the runtime reports the missing field instead of inventing a value.

### 4. Verify setup

```bash
npm run doctor
node onboard.mjs status --json
```

### 5. Start using

Paste a job URL or description. Career-ops will evaluate it, generate local
materials, and track it. It never submits an application for the user.

## Available Commands

| Action | How |
|--------|-----|
| Guided private setup | `npm run setup` |
| Agent-assisted profile refinement | Ask the agent to review setup readiness |
| Evaluate an offer | `/pipeline` with a URL or JD text |
| Search for offers | `/job-scan` |
| Run the canonical scanner | `/job-scan` (`/scan` also works) |
| Process pending URLs | `/pipeline` |
| Generate configured artifacts | `/pipeline` or the local renderers |
| Verify existing artifacts | `/verify` |
| Draft application answers | Use `/pipeline`; submission remains manual |

## Verify Setup

```bash
node candidate-context.mjs --status --json
node verify-pipeline.mjs
```

## Build Dashboard (Optional)

```bash
cd dashboard
go build -o career-dashboard .
./career-dashboard --path ..  # Opens TUI pipeline viewer
```
