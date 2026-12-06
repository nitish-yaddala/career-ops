# Mode: onboarding

Create a private, profile-driven career workspace before evaluating or
scanning jobs.

## Safety and privacy

- Treat resumes, contact details, work authorization, compensation, and
  application history as private user data.
- Store them only in the user layer defined by `DATA_CONTRACT.md`.
- Never put portal passwords, cookies, tokens, or session data in YAML.
- Never copy sample identity or career facts into a real profile.
- Never infer that a person wants the same kind of job they held previously.
  Confirm target roles and constraints with them.
- Never submit an application. The person reviews and submits every form.
- Do not create recurring scans, hooks, or schedulers without a separate,
  explicit request.

## Entry point

Run:

```bash
node onboard.mjs init --preset general --json
node onboard.mjs status --json
```

If the user supplied files, import them with fixed, private destinations:

```bash
node onboard.mjs init --resume "/path/to/master-resume.pdf" --json
node onboard.mjs init --profile "/path/to/profile.yml" --json
node onboard.mjs init --portals "/path/to/portals.yml" --json
```

Use `--preset security` only after the candidate confirms that security roles
are their target.

The command never overwrites existing user files. Markdown and plain-text
resumes become `cv.md`. PDF, DOC, DOCX, RTF, and ODT files are copied to
`inputs/master-resume.<ext>` and still require factual extraction to `cv.md`.

## Onboarding conversation

Ask one focused question at a time. Use a supplied master resume to summarize
the person's background, skills, seniority, industries, and evidence. Ask the
person to correct that summary before saving it.

Then confirm these items rather than guessing:

1. Target role titles and acceptable adjacent roles.
2. Seniority level and employment types.
3. Target locations, remote/hybrid/on-site policy, and relocation limits.
4. Work authorization or sponsorship constraints.
5. Industries to prefer or avoid and any deal-breakers.
6. Compensation floor and target, if the person wants to provide them.
7. The strongest proof points, preferred work, and work they want to avoid.

Write factual resume content to `cv.md`, structured identity and preferences to
`config/profile.yml`, and role-specific framing to `modes/_profile.md`. Remove
the `<!-- onboarding: incomplete -->` marker only after the person confirms the
profile. Do not invent missing metrics, dates, employers, credentials, or
experience.

## Default portal setup

Offer these broad sources as the default because they work across many career
types:

- LinkedIn
- Indeed
- Glassdoor
- Google Jobs/general web job discovery
- Direct company career pages
- Greenhouse, Lever, Ashby, and Workday employer pages

Enable remote boards only when remote work is wanted:

- Remote OK
- Remotive
- We Work Remotely

Specialist sources, such as cybersecurity, healthcare, government, academic,
creative, or country-specific boards, are opt-in. Recommend them from the
confirmed target profile, explain why, and let the person approve or reject
them. A portal that is irrelevant to the profile must remain disabled.

Generate concrete role filters in `portals.yml` from confirmed role titles and
locations. Add direct companies only when the candidate wants them tracked.
The job-scan runner derives LinkedIn and manual broad-source links from the
confirmed profile; it does not need search-engine dorks.

After confirmation, generate the private scanner config:

```bash
node job-scan.mjs configure --preset general --replace
```

Use `--preset security` only for an approved security search.

Keep `title_filter.positive` narrow enough to match target titles and
`title_filter.negative` limited to confirmed exclusions.

## Completion gate

Run:

```bash
node onboard.mjs status --json
npm run doctor
```

Onboarding is complete only when:

- `cv.md` contains the factual master resume;
- `config/profile.yml` contains real identity and confirmed target roles;
- `modes/_profile.md` contains confirmed role framing;
- `portals.yml` has target-title keywords and enabled source preferences;
- `config/job-scan.yml` contains the confirmed preset and scanner selection.

If any gate fails, stay in onboarding mode and fix that item. Do not evaluate,
scan, or generate application material from sample or incomplete data.
