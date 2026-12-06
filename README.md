# Career Ops

Job Scan Portable is a configurable local career-operations system. It combines
the custom `job-scan` discovery workflow with the complete application-material
pipeline: evaluation, research, full-time and contract resumes, cover letters,
application answers, PDF/DOCX rendering, verification, interview preparation,
and local tracking.

Start with [START-HERE.md](START-HERE.md).

## What transfers

The shared system preserves:

- profile-driven broad and specialist job discovery;
- structured fit, eligibility, compensation, and legitimacy evaluation;
- factual XYZ/action-result bullet writing;
- ATS keyword mapping and selective bolding;
- the established full-time and contract visual templates;
- configurable evidence sections;
- cover-letter and application-answer rules;
- PDF and DOCX generation;
- content, employer, page-count, and visual verification;
- interview story preparation and local application tracking.

Candidate identity, resume history, target roles, search locations, evidence,
trackers, reports, and outputs are supplied separately during setup.

## Quick start

```bash
gh repo clone nitish-yaddala/career-ops
cd career-ops
npm ci
npx playwright install chromium
npm run career-ops -- profile create alex --preset general
npm run career-ops -- profile setup alex --replace
npm run career-ops -- run --profile alex --through discover --dry-run
```

Then use `/job-scan` for discovery or `/pipeline` for a job description or URL.
`/scan` remains a compatibility alias.

## Configurable discovery

The general preset works across professions. Its defaults include LinkedIn,
configured company pages, Greenhouse, Lever, Ashby, and Workday. Indeed,
Glassdoor, and Google Jobs are generated as user-opened links.

The security preset keeps reviewed security-focused boards. Broad-source
queries, locations, work mode, and title filters are rebuilt from the
recipient's confirmed profile; specialist feeds remain security-focused.
Regional sources are enabled only when locations match.

Each profile can also register, test and enable its own public job portals.
A successful probe saves a reusable extraction recipe in that profile. See
[Portal recipes](docs/PORTAL-RECIPES.md).

## Candidate and system layers

`config/profile.yml`, `config/documents.yml`, `config/job-scan.yml`, `cv.md`,
evidence, story banks, trackers, job descriptions, reports, and outputs are
private. Shared prompts and tools remain candidate-neutral. See
[DATA_CONTRACT.md](DATA_CONTRACT.md).

## Safety

- Generated claims must be supported by the candidate's factual sources.
- The system fails closed when identity, resume, paths, or requested artifact
  inputs are incomplete.
- Portal credentials are never collected.
- The system does not log in, accept terms, upload, message, or submit.
- Scans are user-started; no hooks, schedulers, services, or recurring jobs are
  installed.
- Selected job sources receive search terms and locations, not resume/contact
  data. AI-provider data handling follows the user's configured AI CLI.
- Rendering and tracking are local, and this project adds no telemetry.

## Safe transfer

Never share a working candidate folder. Create a clean copy:

```bash
npm run portable:export -- --output "/path/to/job-scan-portable"
```

The exporter uses an explicit allowlist, rejects unsafe paths and common private
data patterns, and writes SHA-256 hashes to `SOURCE-MANIFEST.json`.

## Origin and license

This system retains and extends the open-source
[career-ops](https://github.com/santifer/career-ops) project by Santiago
Fernandez de Valderrama. The portable `job-scan` and application workflow add a
candidate-neutral configuration and verification layer. See [LICENSE](LICENSE)
and [CITATION.cff](CITATION.cff).
## Shared engine and candidate profiles

Create isolated candidate workspaces with `npm run career-ops -- profile create alex`.
Each candidate supplies a comprehensive master resume and confirms factual intake;
all candidates use the existing shared writing, layout, research and verification rules.
See [Profile workflows](docs/PROFILES.md) and [Master resume intake](docs/MASTER-RESUME.md).
The existing root candidate remains available through legacy commands.

