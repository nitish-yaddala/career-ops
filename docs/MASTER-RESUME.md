# Comprehensive master resume intake

Every new candidate is first asked:

> Please provide your most complete master resume or career-history document. It can be long and unfinished. Include all roles, projects, responsibilities, methods, tools, results, education, and credentials you want considered. If you do not have one, we can build it from your existing resumes and your answers.

A master is a comprehensive factual inventory. Neither page count nor file count establishes completeness. It has no arbitrary resume page limit. The existing canonical writing, factuality, verification and application page rules under `skills/resume/` continue to govern every tailored document.

## Private files and authority

Use an explicit `--profile <id>` with every CLI command. Paths below are relative to that selected workspace under `profiles/<id>/`.

| File | Purpose |
|---|---|
| `master-resume.yml` | Structured factual inventory, stable fact IDs and source references |
| `inputs/master-sources/` | Preserved byte-for-byte originals and complete extracted UTF-8 text |
| `data/intake.json` | Sole authority for questions, answers, coverage, conflicts, review and acceptance |
| `data/master-resume.full.md` | Complete private review: all structured records, disclosure choices and all extracted source content |
| `data/master-resume.writer-preview.md` | Proposed outward-approved factual view before confirmation |
| `cv.md` | Deterministic writer-safe projection of confirmed, disclosure-approved structured facts |
| `data/master-history/` | Previous factual master revisions, preserved before corrections |

The full private review includes excluded/superseded records and source wording so omissions can be reviewed. It must never be used as an outward application. The writer view includes every confirmed outward-approved structured record, including detailed projects, methods, evidence and stories. Candidate-only records and nested candidate-only details are removed; an `approved_sanitized` record contributes only its approved wording. Original sources remain private even when some derived factual records are public. Writers must use `cv.md`, confirmed profile settings and the canonical rules, never the private full review as an application draft.

Existing legacy roots retain their current `cv.md` authority without automatic migration or claims of completed intake. Starting a draft legacy inventory through the library keeps legacy authority until reviewed explicit adoption. New profile workspaces always require accepted structured facts; a missing master never falls back to the engine's CV or another candidate. The CLI deliberately requires a selected profile; legacy adoption is an explicit library operation or the reviewed profile import workflow.

## Working through intake

```text
node master-resume.mjs init --profile <id>
node master-resume.mjs import --profile <id> --file /path/to/comprehensive-resume.docx
node master-resume.mjs review --profile <id>
node master-resume.mjs questions --profile <id> --limit 3
node master-resume.mjs answer --profile <id> --question <question-id> --text "Candidate's answer"
node master-resume.mjs update --profile <id> --file /path/to/edited-master.yml --reason "Candidate supplied project details"
node master-resume.mjs review --profile <id>
node master-resume.mjs confirm --profile <id> --candidate-confirmed --statement "I reviewed the full record, original extraction, chronology, questions, conflicts and disclosure choices and confirm their accuracy."
node master-resume.mjs status --profile <id> --json
```

`init` is idempotent and never replaces existing private files. Import as many candidate-selected sources as useful; reimporting identical bytes is a no-op. The import returns a source ID and exact page/paragraph/character/line locators. Text and Markdown preserve all original UTF-8 bytes, including late appendices. Original files are copied before extraction and protected by SHA-256 checks. Files already under application output/staging directories are rejected as new factual evidence.

Import deliberately does not guess employers, titles, dates, tools or accomplishments from arbitrary prose. The source text is retained completely; an agent/candidate structures its facts in `master-resume.yml` using the schema and targeted questions, then applies the complete proposed file through `update`. Source mapping questions remain blocking until factual records reference that source. Source counts and mapped record counts are extraction-coverage signals, never proof of correctness.

`questions` shows at most three unanswered focused questions by default, with blockers first and the purpose of each question. Answers are retained with stable answer IDs and can supply self-attested provenance; public URLs are unnecessary. An answer does not silently rewrite a factual field. Apply known facts or explicit unknown states with `update`, review the complete result and obtain candidate confirmation. `--state unknown`, `not_applicable` or `declined` records those decisions without inventing details. A candidate who has no source document can answer the initial master request and build structured records with the returned answer ID; no source-file minimum applies.

`review` saves the entire private record and the writer preview. Inspect chronology, role/project context, unreadable or omitted portions, pending questions, unsupported metrics, conflicting sources, source locators and disclosure. Open the full private review and original files when checking extraction. The CLI summary and JSON output expose blockers and coverage. Candidate confirmation is an explicit flag plus a statement; extraction or an agent running the command alone is not candidate approval.

## Structured fields

The machine schema is `schemas/master-resume.schema.json`; the blank template is `templates/master-resume.template.yml`. Validation enforces required shapes, stable unique IDs, source and linked-fact references, dates, confirmation and disclosure. It permits profession-specific extra detail on substantive records without forcing security sections onto other professions.

Every substantive record has these fields:

```yaml
id: <stable-local-fact-id>
original_wording: <unabridged-source-wording>
source_refs:
  - source_id: <returned-source-id>
    locator: <returned-locator-id-or-all>
# Alternatively: source_refs: [{answer_id: <saved-candidate-answer-id>}]
confirmation: {state: draft, revision: 1}
disclosure: {state: public}
```

Confirmation states are `draft`, `confirmed`, `needs_clarification`, `superseded` and `excluded`. Draft and new corrected facts require candidate review. `needs_clarification` is a current blocker even if older intake was accepted. Excluded facts stay in the private master and review but leave the writer view. Do not strip unsupported numbers from history; exclude/correct the metric and any dependent wording before publication.

Use `disclosure: {state: candidate_only}` for private details. Use `disclosure: {state: approved_sanitized, approved_wording: "<candidate-approved wording>"}` to publish only the approved text while retaining the detailed private record. Nested engagements and responsibility/method records can carry their own source references and disclosure.

| Section | Useful factual fields |
|---|---|
| `employment` | `employer: {name, approved_display_name, aliases, industry}`, actual `title`, `employment_type`, `location`, `work_model`, `dates`, `team`, `ownership`, `responsibilities`, `methods`, `engagements`, `outcome`, linked project/claim IDs |
| `engagements` within employment | Own common record fields plus `client`, `legal_employer`, `relationship`, `dates`, `scope`, `deliverables`; retain employer/client distinction and separate name permissions |
| `career_periods` | `kind`, `label`, `description`, `dates`; broad transition/break labels and declined explanations are acceptable |
| `projects` | `name`, `context`, `purpose`, `users`, `inputs`, `outputs`, `dates`, `contribution`, `ownership`, `deliverables`, `methods`, `validation`, `dependencies`, `challenges`, `tradeoffs`, `collaborators`, `scope`, `outcome`, `links` |
| `capabilities` | `name`, `context`, `level`, `recency`, `methods`, supporting `role_ids`/`project_ids` |
| `achievements` | `action`, `outcome`, `method`, `scope`, `attribution`, optional `metric_ids`, linked roles/projects |
| `metrics` | `definition`, `value` or `range`, `unit`, `period`, `baseline`/`comparison`, `denominator`, individual/team `attribution`, provenance |
| `evidence` | Findings, publications, research and other proof; `kind`, `title`, `detail`, `link`, appropriate domain methods, impact, validation and disclosure |
| `education` | `institution`, `degree`, `subject`, `status`, actual `dates`, `coursework`, linked projects |
| `credentials` | `name`, `issuer`, `status`, `issued`, `expires`, approved `link` |
| `additional_experience` | Leadership, mentoring, teaching, service, languages and memberships; contributions and outcomes |
| `stories` | Existing `story_reference`, situation/task/action/result/reflection, personal contribution, source `claim_ids` |

Use `dates: {start: <date>, end: <date>}`. Each date contains `value`, `precision` (`day`, `month`, `year`, `unknown`), and `current`. For example, an unknown end date is `{value: null, precision: unknown, current: false}`; a present end date uses `current: true`. A year-only date retains `precision: year`; set `approximate: true` when the candidate approves an approximate date. The system asks about overlaps and broad gaps inside the included career span, preserves legitimate concurrent roles, and never computes years by adding overlapping jobs. It never demands protected personal explanations.

A missing optional metric or qualitative result does not block supported work. A known number needs its definition, unit, measurement period, baseline/comparison and attribution; percentages/rates also need a denominator. Unsupported numeric claims must be corrected or excluded. Unknown fields use `{status: unknown|not_applicable|declined, note: "<optional candidate-approved note>"}`. Targets and search preferences remain in `config/profile.yml`; identity refers to that file rather than duplicating it.

## Extraction and recovery

Markdown/text is lossless UTF-8. PDF uses `pdftotext -layout` when installed, with no page-range truncation and page locators. DOCX and ODT use available Python standard-library ZIP/XML tools; DOCX includes document text, tables, headers, footers, notes, comments and hyperlink targets. DOC uses available `antiword`; RTF uses available `unrtf`. Tools receive argument arrays, run without a shell and have bounded execution/output resources. None is automatically installed or started as a service.

Missing tools, unreadable files, failed/empty extraction and textless PDF pages produce visible `extraction_needed` blockers; they never become complete by file presence or candidate confirmation alone. Extraction confidence remains separate from factual confirmation. Graphics, scanned pages, complex reading order, embedded objects and tracked changes require comparison against the originals. Intentionally blank pages may be acknowledged during verified extraction.

Supply a complete verified text extraction when an adapter cannot read the source:

```text
node master-resume.mjs extract --profile <id> --source <source-id> --file /path/to/verified.txt --candidate-verified --note "Candidate checked every original page, table, appendix and relevant link; omitted portions explained here."
node master-resume.mjs review --profile <id>
```

This preserves the source original, previous extracted files and revision history. It replaces only the current extraction pointer, creates locators, invalidates acceptance and requires renewed factual review. It does not invent OCR or claim that an unreadable image has been read.

## Corrections, conflicts and stale state

`update` takes the complete edited master, validates it, retains the prior revision and increments the revision. It refuses source-original/provenance changes. A source correction uses a new import or verified extraction; the original bytes are never overwritten. All changes invalidate the accepted record and identify downstream generation artifacts as stale. Existing run manifests separately compare those input hashes.

To record conflicting factual values, use `conflict --file <JSON>` with `{id, record_id, field, values: [<first>, <second>], reason}`. Both values remain in the ledger. Resolve with `resolve-conflict --conflict <id> --text "<candidate correction>" --candidate-confirmed`, update the factual record if necessary, review and reconfirm. The resolution records candidate provenance; it does not guess which normalized field to change.

Manual `cv.md` edits fail readiness because both the accepted hash and deterministic projection are checked. Reconcile by incorporating the factual correction through `update` and then confirming, or explicitly rebuild with `render --reconcile` after preserving the divergence under `inputs/master-sources/manual-view-<hash>.md`. A divergent legacy CV similarly requires `confirm --reconcile` for intentional reviewed adoption. Reconciliation never silently establishes acceptance.

Readiness is recalculated on every request from schema validation, selected identity, original/extraction hashes, current blockers/conflicts, the factual master revision/hash, accepted intake decisions, confirmation history and generated full/writer hashes. A stale ledger acceptance, new unresolved fact, altered answer, wrong-profile ledger or manually edited view fails closed. Only `data/intake.json` stores completeness decisions; the master carries only its ledger reference.

## Library and checks

All operations are synchronous and accept an explicit `workspaceRoot`:

- `initializeMasterResume(root)` — idempotent foundations and first request.
- `loadMasterResume(root)`, `validateMasterResume(master)` — inventory and structural diagnostics.
- `importMasterResume(root, file, options)` — preserved import and extraction.
- `attachMasterResumeExtraction(root, sourceId, file, {candidateVerified, note})` — explicit verified recovery.
- `updateMasterResume(root, completeMaster, {reason})` — validated factual revision.
- `reviewMasterResume(root)` — complete private review, writer preview, chronology, questions and coverage.
- `answerIntakeQuestion(root, questionId, {status, text})` — candidate statements and provenance.
- `recordIntakeConflict(root, conflict)`, `resolveIntakeConflict(root, id, {candidateConfirmed, text})` — preserved conflict/correction history.
- `confirmMasterResume(root, {candidateConfirmed, statement, reconcile})` — explicit reviewed acceptance and views.
- `renderMasterResume(root, {reconcile})` — deterministic projections with divergence protection.
- `getMasterResumeStatus(root)` — `{ready, mode, errors, warnings, revision, masterHash, viewHash, acceptedRevision, acceptedHash, intakeRevision, completeness}` for structured workspaces; explicit legacy/unreviewed status otherwise.

Writes are atomic and use `data/master-resume.lock` to prevent competing intake writers. A stale lock is reported busy; inspect its PID and contents before explicit manual recovery. No automatic age-based lock deletion occurs. Workspace paths reject escapes and symlink escapes.

Run `node test-master-resume.mjs`. Tests use fictional temporary workspaces, long and sparse sources, disclosure, unknown/approximate dates, overlaps/gaps, metrics, corrections, stale acceptance, manual edits, conflict recovery, real DOCX/PDF adapters when available, existing employer-verifier consumption and two candidates. No tests alter current private candidate files.

An irrelevant imported source can be excluded explicitly with `exclude-source --profile <id> --source <source-id> --candidate-confirmed --reason "<candidate reason>"`. Its original and any extracted content remain in the private review/history. It no longer blocks supported work because of unreadable portions, and factual records relying only on excluded sources cannot be accepted. The corresponding library API is `excludeMasterResumeSource(root, sourceId, {candidateConfirmed, reason})`.

Intake mutations also acquire the shared workspace writer lock at `data/.career-ops.lock`, so an active run and intake correction cannot write the same profile concurrently. External `data/master-resume.lock` ownership makes generation status busy; the operation that owns it can still return its final readiness result. Neither lock is removed based on age.

The writer projection also withholds a parent record's raw quote when it contains nested candidate-only/sanitized/excluded details, or references a withheld metric. This prevents verbatim source wording from reintroducing protected facts. Raw wording remains complete in the private review. A linked excluded metric that still occurs in normalized outward wording remains a blocker until that wording is corrected.

Validation scopes extraction locator IDs to their individual source; factual record and source IDs remain unique across the master. Nested outward-visible factual records receive the same provenance and disclosure checks as their parent, and nested source references count toward extraction coverage. Employer industry/context never substitutes for a nonempty actual or explicitly approved display name. Empty/whitespace source content remains extraction-needed until nonempty verified recovery or an explicit source exclusion. Timeline review covers included dated education and independent/academic/volunteer/open-source work as well as employment and career periods; unknown dates remain uncertain, and gap explanations remain optional.

Generated timeline advisories carry a source marker bound to their exact question ID. Only obsolete, nonblocking questions with that marker resolve automatically. Explicit timeline blockers, including generated questions promoted to blocking, stay pending through repeated review and chronology changes until their resolution or answer is recorded.
