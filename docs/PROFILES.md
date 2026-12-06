# One engine, private candidate workspaces

Use the same writing, layout, research and verification rules for every candidate.
Their facts, preferences, sources, histories and documents live in separate
`profiles/<id>/` workspaces. Profiles are excluded from Git and portable export.
The original root-level candidate remains available through the legacy commands;
creating a profile does not move or overwrite those files.

## Start a candidate

```text
npm run career-ops -- profile create alex --preset general
npm run career-ops -- profile setup alex --replace
node master-resume.mjs --help
```

Use the security preset when the candidate wants security roles. Setup asks for
confirmed targets, geography, employment preferences, eligibility, document choices,
and board preferences. The first master-intake question asks for the person's most
complete career-history document, which may be any length. Follow
[MASTER-RESUME.md](MASTER-RESUME.md) for source import, questions, correction and
candidate confirmation. Complete facts are preserved privately; only confirmed,
outward-approved material is supplied to application writers.

Creation writes blank configuration templates. `--replace` explicitly fills
those selected-profile templates during setup; it never selects the legacy root
or authorizes overwriting the factual master. For an established profile, inspect
the settings and supply replacement only when you intend that configuration update.

No candidate value falls back to the original user or another profile. Missing
or conflicting identity, source material or configuration produces an explicit
error. Candidate facts and preferences cannot change shared writing requirements.

## Plan and execute

```text
npm run career-ops -- plan --profile alex --through discover
npm run career-ops -- run --profile alex --through discover --dry-run
npm run career-ops -- run --profile alex
npm run career-ops -- resume --profile alex --run RUN_ID
npm run career-ops -- status --profile alex --run RUN_ID --json
```

Planning and dry runs make no network requests or candidate writes. Runs support
context, discover, deduplicate, fetch, evaluate, research, write, render, verify,
and track stages. `--from` and `--through` choose an endpoint; their prerequisites
must exist. Default runs finish at local tracking unless the profile's
`discovery_only` preference selects discovery/deduplication. An explicit endpoint
overrides that preference, and resume can extend a previous endpoint. `--max-roles` bounds a run
(default 20, maximum 100). Source failures and per-role failures remain visible.

To process a supplied JD without scanning boards, place `jd.md` under a role
directory inside the candidate's configured output root and run:

```text
node career-ops.mjs run --profile alex --from fetch --role-dir "output/Company/Role"
```

For a selected public job URL use `--job URL`; for several explicit roles use
`--roles-file PATH`. The latter is a private JSON array with stable `id`, public
`url` when available, workspace-relative `directory`, and optional `jd_file`.
Directories must stay inside the configured output root.

## Existing agent execution

The local runner performs deterministic tools and calls the existing renderers and
verifiers. Evaluation, research and writing use the current supported coding-agent
host and canonical specialists; the runner does not introduce a provider or API key.

A `needs_agent` result points to a private task packet containing the exact
profile, run, stage, input revision, canonical policy files, source pointers and
expected outputs. In an active agent session, read that packet and perform the
task, keeping candidate files in the selected workspace. Return the packet's
`task_id`, `profile_id`, `run_id`, `input_key`, and required check results in a
private result JSON file, then acknowledge it and resume:

```text
node career-ops.mjs complete --profile alex --run RUN_ID --task TASK_ID --result data/result.json
node career-ops.mjs resume --profile alex --run RUN_ID
```

Expected artifacts are checked before acknowledgment. A verification repair
acknowledgment merely requests an actual verifier rerun; it cannot mark failed
checks successful. The canonical single substantive repair retry is retained.
Unknown role type blocks writing. Full-time and contract rendering follow the
explicit evaluated route, retaining existing directory conventions for legacy use.

Resume reuses valid evidence only when the profile, relevant facts/configuration,
policies and actual outputs still match. A changed rendered document invalidates
verification. Repeated resume does not regenerate an unchanged pending agent task.
Run manifests describe execution; the existing candidate trackers remain the
source of application state. A generated package never means an application was
submitted.

## DOCX-only visual review

When DOCX is enabled and PDF is disabled, content verifiers still run. The visual
gate requests an identified independent agent or human to inspect the actual DOCX
in a document viewer or an accurate preview. This review does not consume the
substantive repair retry. It cannot be satisfied by a writer saying the file exists.

Write `docx-visual-review.json` in the role directory with `schema_version: 1`,
the exact `profile_id`, `run_id`, `role_id`, `reviewed_at`, substantive `notes`, and
`reviewer: {kind: "human" | "independent_agent", id: "reviewer identifier"}`.
`artifact_hashes` maps each requested DOCX basename to its SHA-256 hash;
`source_hashes` maps `resume.md` and enabled `cover-letter.md` to their hashes.
`page_counts` maps each DOCX basename to its actual observed page count.
`evidence_refs` lists inspectable workspace-relative DOCX or preview paths.
`checks` must contain true for layout, readability, section_order, header,
no_clipping and source_integrity. Canonical resume page limits still apply.

Acknowledge the pending task using the ordinary identity-bound result command,
then resume. The runner validates review provenance and artifact/source hashes and
reruns content checks. It records this as declared independent review, separately
from automated PDF verification. Changing a reviewed artifact or source invalidates
the review and requires a new one.

## Locking and recovery

Only one supported writer holds a candidate workspace at a time. Different
profiles can run independently. Inspect an interrupted owner's lock:

```text
node career-ops.mjs lock-status --profile alex
```

After confirming the reported owner has stopped, recover with the exact displayed
token and `unlock --profile alex --lock-token TOKEN --confirm-owner-stopped`.
Age alone never proves a process is dead. This is local routing and cooperative
writer isolation, not a boundary between people who can read the same OS files.

## Legacy copy and safe sharing

Preview an optional copy of the current root candidate into a new workspace:

```text
node career-ops.mjs profile import-legacy my-security --dry-run
node career-ops.mjs profile import-legacy my-security
```

Import copies private facts and histories, checks source/destination hashes, and
refuses an existing destination. Original files remain authoritative and unchanged.
The private legacy company inventory and historical notes are retained.
Root-level tracker files and pending tracker additions are preserved; an existing
canonical tracker takes precedence when both tracker locations are present. Previous
structured masters and intake acceptance are archived under `inputs/legacy-state/`;
they do not silently grant acceptance to the new profile identity.
The imported workspace requires explicit master review/adoption. Ordinary blank
profile creation never copies the original candidate.

Share only a clean system export:

```text
npm run portable:export -- --output PATH_TO_NEW_PORTABLE_COPY
```

Export excludes all profiles, originals, masters, intake records, histories and
outputs, and checks known profile identities for contamination of allowed shared
files. It reports the affected file and category without printing private values.
Applications, uploads, messages, portal login and recurring scans remain manual.

## Shared reference availability

`node career-ops.mjs policy-status` inventories the support files referenced by
the canonical policies. Plans and agent task packets carry that same inventory.
The eight support resources absent from the original source have been reconstructed
with explicit user approval and independent review. Each reference identifies its
canonical sources and reconstruction status; this does not claim recovery of the
original missing text. The detailed canonical rules retain precedence. Unspecified
original labels or details are distinguished from derived operating guidance.

All eight resources are included by the clean exporter. Their hashes invalidate
affected cached work when a reference is restored or revised. Missing future
dependencies remain visible in the inventory and task packets; never claim an
unavailable file was read.
