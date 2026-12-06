# Customization Guide

## First-run profile

Run `npm run setup` for guided local setup. `/career-ops setup` can refine the
result, and `npm run onboard -- init` remains the low-level initializer. Setup
can start from a profile file, a Markdown/text CV, or a
PDF/DOC/DOCX/RTF/ODT master resume.

`config/profile.yml` is the structured source of truth for identity and search
preferences. `cv.md` remains the factual resume source.
`config/job-scan.yml` is the private source of truth for scanner enablement.
`config/documents.yml` is the private source of truth for local output paths,
requested artifacts, evidence-section inclusion, and header location.

Key sections:
- **candidate**: Name, email, phone, location, LinkedIn, portfolio
- **target_roles**: Your North Star roles and archetypes
- **narrative**: Your headline, exit story, superpowers, proof points
- **compensation**: Target range, minimum, currency
- **location**: Country, timezone, visa status, on-site availability
- **search_preferences**: Seniority, employment type, target locations,
  remote policy, industries, deal-breakers, and portal preferences

## Document choices (config/documents.yml)

Keep every configured destination project-relative. The runtime rejects
absolute paths, traversal outside the project, executable settings, and
unsupported fields.

- **paths**: Local output, staging, and interview-material directories
- **artifacts**: PDF, DOCX, and cover-letter choices
- **evidence**: `auto`, `true`, or `false`, plus title and private source path
- **presentation.header_location**: `candidate`, `target`, or `omit`

These settings cannot weaken shared writing, XYZ bullet, layout, evidence, or
verification rules. Email and phone remain optional for scanning, but a
requested application artifact requires at least one direct contact method.

## Target Roles (modes/_profile.md)

Keep shared scoring logic in `modes/_shared.md`. Put every person-specific role
map in `modes/_profile.md`:

```markdown
| Archetype | Thematic axes | What they buy |
|-----------|---------------|---------------|
| **Your Role 1** | key skills | what they need |
| **Your Role 2** | key skills | what they need |
```

Also update "Adaptive Framing" to map factual projects to each target role.
Never put a person's role assumptions or proof points in `_shared.md`.

## Portals (portals.yml)

Start from `templates/portals.template.yml`. Onboarding enables broad sources
and creates concrete queries from confirmed roles and locations.

1. **title_filter.positive**: Keywords matching your target roles
2. **title_filter.negative**: Tech stacks or domains to exclude
3. **search_queries**: Queries for broad boards and ATS pages
4. **tracked_companies**: Companies to check directly

The broad defaults are LinkedIn, Indeed, Glassdoor, Google Jobs, direct company
career pages, Greenhouse, Lever, Ashby, and Workday. The Node runner automates
LinkedIn and configured ATS boards. Indeed, Glassdoor, and Google Jobs remain
user-opened links. Remote, regional, and profession-specific portals are
opt-in. The security preset is `presets/security.yml`; the original
AI/automation portal collection remains under `examples/ai-automation/`.

## Resume presentation

The maintained full-time and contract rules are
`skills/resume/resume-layout.md`,
`skills/resume/resume-layout-contract.md`, and
`skills/resume/render-contract.js`. The PDF renderer is
`generate-html-pdf.mjs`; the DOCX renderer is `generate-resume-docx.mjs`.

The established presentation uses these design tokens:
- **Fonts**: Space Grotesk (headings) + DM Sans (body) -- self-hosted in `fonts/`
- **Colors**: Cyan primary (`hsl(187,74%,32%)`) + Purple accent (`hsl(270,70%,45%)`)
- **Layout**: Single-column, ATS-optimized

Changing shared layout rules affects every candidate. Do it only as an explicit
system customization, then rerun the document and visual verification tests.
Update the bundled files under `fonts/` if switching fonts.

## Negotiation Scripts (modes/_profile.md)

The negotiation section provides frameworks for salary discussions. Replace the example scripts with your own:
- Target ranges
- Geographic arbitrage strategy
- Pushback responses

## Automation boundary

Setup does not install hooks, schedulers, services, or unattended jobs. Portal
credentials are not part of candidate configuration, and application
submission remains manual.

## States (templates/states.yml)

The canonical states rarely need changing. If you add new states, update:
1. `templates/states.yml`
2. `normalize-statuses.mjs` (alias mappings)
3. `modes/_shared.md` (any references)
