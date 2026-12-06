# Data contract

The portable system has two layers. Shared rules can be transferred; candidate
data cannot.

## Private candidate layer

Named candidates keep this entire layer under `profiles/<id>/`. The existing
root candidate remains a legacy workspace. `master-resume.yml`, its complete
private review view, `data/intake.json`, and `data/runs/` are private. The intake
ledger alone governs completeness acceptance; a master contains a reference to it.
Never transfer a profile folder with the shared engine.
`config/legacy-company-inventory.json` is also private: explicit legacy import
preserves the original embedded company choices and historical notes there.

Never include these files in a shared copy:

| Path | Content |
|---|---|
| `cv.md` | Factual master resume |
| `inputs/*` | Imported source documents |
| `config/profile.yml` | Identity, targets, eligibility, and preferences |
| `config/documents.yml` | Local paths and artifact choices |
| `config/job-scan.yml` | Search queries and enabled scanners |
| `modes/_profile.md` | Confirmed role framing |
| `modes/_scan-profile.md` | Optional private scan notes |
| `article-digest.md` | Evidence library |
| `interview-prep/*` | Story bank and interview material |
| `portals.yml` | Candidate company and portal choices |
| `config/portal-recipes.json` | Profile-local custom portals and tested extraction recipes |
| `data/*` | Trackers, scan history, and outcomes |
| `jds/*` | Saved job descriptions |
| `reports/*` | Evaluation reports |
| `output/*` | Generated and staged artifacts |

Portal credentials, cookies, tokens, and session data do not belong anywhere in
this project.

## Shared system layer

The transferable layer includes:

- `skills/resume/*`: canonical writing, layout, evidence, and application rules
- `.claude/agents/*`, selected `.codex/agents/*`, and skill/command wrappers
- `candidate-context.mjs`, `lib/*`, `setup.mjs`, and `onboard.mjs`
- document renderers and verifiers
- `job-scan.mjs`, reviewed scanner adapters, and blank scanner presets
- blank templates, fonts, documentation, and tests
- local tracker maintenance tools

Examples and templates are not candidate evidence. Setup must replace or confirm
every candidate value before use.

## Rule

Candidate-specific changes go only to the private layer. They cannot weaken
shared factuality, layout, verification, privacy, or manual-submission rules.

Create a shareable copy only with `npm run portable:export`; never distribute a
working candidate directory.
