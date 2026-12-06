# Safe transfer

Do not share a working career-ops directory directly. It can contain resumes,
contact details, work authorization, document preferences, evidence and story
banks, application history, reports, imported documents, tracking data, local
outputs, and private scan preferences.

Generate a clean copy instead:

```bash
npm run portable:export -- --output "/path/to/career-ops-portable"
```

The exporter:

- uses an explicit allowlist of reviewed discovery, evaluation, writing,
  rendering, verification, interview, and tracking system files;
- adds the complete portable onboarding and candidate-context layer;
- excludes the complete user layer;
- excludes local hook settings and automatic authority;
- rejects symlinks, absolute user paths, common secret formats, and hidden
  bidirectional or zero-width controls;
- writes `SOURCE-MANIFEST.json` with the source commit and a SHA-256 hash for
  every exported file.

It refuses to overwrite an existing output path.

The manifest must include the blank profile/document templates, `setup.mjs`,
`lib/candidate-config.mjs`, `candidate-context.mjs`, `skills/resume/`, the
document renderers and verifiers, and the canonical `job-scan` files.

The clean copy must not contain the current user's `config/profile.yml`,
`config/documents.yml`, `config/job-scan.yml`, resume, imported documents,
evidence/story banks, portals, tracking data, reports, interview material, or
outputs.

The recipient runs:

```bash
npm install
npm run setup
claude
```

`npm run onboard -- init` remains available for low-level initialization.
PDF/DOC/DOCX/RTF/ODT imports are copied locally and still require factual text
extraction. No credentials, hooks, schedulers, services, or submission
authority are transferred. Application submission remains manual.

At runtime, enabled public job sources receive configured search terms and
locations. Candidate resumes and contact details are not sent to those sources.
An AI CLI may send files it reads to its configured provider under that CLI's
own data policy. Rendering, verification, and tracking stay local; the portable
system adds no telemetry or listener.
