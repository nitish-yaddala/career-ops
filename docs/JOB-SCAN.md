# job-scan

`job-scan` is the portable name for the custom workflow previously invoked as
`/scan`. Its discovery agent remains `portal-scanner`; the migration-generated
name `source-command-scan` is retained as an alias.

## What became configurable

- Candidate facts come from a confirmed profile or master resume.
- Role queries, title filters, locations, work modes, and company lists are
  candidate-specific.
- The general preset is profession-neutral.
- The security preset keeps the specialist security boards. Role queries and
  positive title filters still come from the confirmed candidate profile.
- Canadian regional scanners use location-aware `auto` selection.
- Scanner YAML contains IDs and enablement only. It cannot inject commands,
  script paths, or arguments.

## General defaults

| Source | Default | Operation |
|---|---:|---|
| LinkedIn | On | Public jobs endpoint with browser fallback |
| Greenhouse, Lever, Ashby | On when companies are configured | Public ATS APIs |
| Workday | On when companies include Workday metadata | Public Workday CXS API |
| Direct company pages | Included | Configured company list; unsupported pages remain manual |
| Indeed | On | Search link for the user to open |
| Glassdoor | On | Search link for the user to open |
| Google Jobs | On | Search link for the user to open |
| HiringCafe | Off | Optional browser adapter |
| Security and regional boards | Off | Enable through the security preset or explicit config |

Indeed, Glassdoor, and Google Jobs are defaults, but they are not silently
scraped. Their login and anti-bot boundaries are respected.

For a board outside the built-in registry, use the [portal recipe workflow](PORTAL-RECIPES.md).
Enabled recipes read public listings into the same profile pipeline and use
its title, company, location and date checks.

## Setup

From a profile:

```bash
node onboard.mjs init --profile /path/to/profile.yml
node job-scan.mjs configure --preset general --replace
node job-scan.mjs status
```

From a master resume:

```bash
node onboard.mjs init --resume /path/to/master-resume.pdf
```

The agent must extract facts, ask the candidate to confirm target roles and
locations, finish the profile and portal configuration, then run
`job-scan.mjs configure`.

Use `--preset security` only for candidates targeting security roles.

## Run

```bash
node job-scan.mjs scan --dry-run
node job-scan.mjs scan
```

Dry run performs no network requests and no local pipeline writes.

## Authority

A scan may access the configured public job endpoints and write local pipeline
and scan-history data. Some optional adapters launch Playwright, and a few can
use Windows `node.exe` under WSL for browser compatibility.

The portable workflow does not include the legacy embedded company registry or
the self-modifying company auto-register script. It does not use credentials,
install hooks, start services, schedule scans, or submit applications.
