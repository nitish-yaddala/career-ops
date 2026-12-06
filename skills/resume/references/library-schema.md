# Experience library schema

Reconstructed support reference, 2026-11-21. The missing original was not recovered. This working index is derived from the canonical call sites below; it does not introduce another factual master, completeness ledger, or rendering schema. The candidate-context contract, workflow router, current factual-master contract, and applicable route-specific policies take precedence.

## Three different data structures

| Structure | Purpose and authority |
|---|---|
| Factual inventory | The selected workspace's confirmed `master-resume.yml`, governed by the [machine schema](../../../schemas/master-resume.schema.json) and [current master authority rules](../../../docs/MASTER-RESUME.md#private-files-and-authority). Legacy `cv.md` remains authoritative until explicit reviewed adoption. |
| Experience Library | A transient, in-memory index used to find and compare approved facts for a particular JD or batch. This reference reconstructs its shape from Phase 0. It does not change facts or decide readiness. |
| Layout handoff | The per-role content/rendering structure specified by [full-time layout intake](../resume-layout.md#intake-schema-from-resume-tailoring-phase-4) or [contract layout intake](../resume-layout-contract.md#intake-schema-from-resume-tailoring-contract-role-phase-4). Build it after matching and writing; it is not a source of new evidence. |

Follow [mandatory context loading](../candidate-context.md#mandatory-context-load) before indexing. For structured profiles, `cv.md` is the confirmed writer-safe view. Full private reviews and original imports can contain withheld, excluded or unconfirmed details; their existence does not authorize including them in a writing index. Use the configured evidence and story sources only within their approval/disclosure boundaries.

## Working index shape

This is a reconstructed representation of the fields actually requested by Phase 0, not a claim about the original missing JSON key names. Placeholder strings illustrate relationships, not candidate facts. They must never enter a final application.

```json
{
  "source_revision": "<current source/master revision reference>",
  "roles": [
    {
      "fact_id": "<stable role ID or source locator>",
      "title_as_held": "<confirmed held title>",
      "company_as_held": "<confirmed employer>",
      "dates_as_held": "<confirmed dates with their actual precision>",
      "bullets": [
        {
          "fact_id": "<stable claim ID or source locator>",
          "verbatim": "<complete approved source wording>",
          "lead_action_verb": "<verb observed in that wording>",
          "outcome": "<confirmed result, scope, consequence or artifact>",
          "method": "<confirmed tool, technique or workflow>",
          "themes": [],
          "keywords": [],
          "source_refs": [],
          "metric_ids": [],
          "role_ids": [],
          "project_ids": []
        }
      ]
    }
  ],
  "tools_and_technologies": [],
  "certifications": [],
  "education": [],
  "observed_bullet_style": "<observed length/density; not a factual claim>",
  "title_equivalence_flags": []
}
```

Populate the index as follows:

- Retain held employer, title and dates exactly. A target headline or proposed industry clarifier does not replace employment identity.
- Retain all approved bullet wording verbatim before deriving tags or rewriting. Link a rewrite to its source fact rather than replacing the original evidence with the tailored sentence.
- Extract outcome and method separately. A duty without a supported outcome remains incomplete; do not fill it with a plausible metric.
- Apply the caller's theme tagging to actual work. Domain tags are conditional, not a default security taxonomy.
- Deduplicate the tool/technology and qualification indexes while retaining supporting role/project/source links. Similar language in separate resumes is not proof of separate accomplishments.
- Treat inferred writing density as a drafting observation, not permission to exceed the selected layout's page or quality rules.
- Surface title-equivalence flags for review. Never silently rewrite a held title.

Counts reported after indexing describe extraction coverage. A thin-library warning motivates focused discovery; neither file count nor page count establishes factual completeness. See [master intake and acceptance](../../../docs/MASTER-RESUME.md#private-files-and-authority).

## Contract extension on each relevant bullet

Preserve the caller's exact field names:

| Field | Meaning |
|---|---|
| `engagement_type` | The actual kind of engagement, such as assessment, advisory, tooling or the profession's supported equivalent. The security examples in the caller are conditional examples, not a universal closed enum. |
| `deliverable` | The named artifact produced, not a generic responsibility. |
| `environment_stack` | Tools, services, languages and platforms confirmed for this particular engagement. This supplies `environment_line` in the contract handoff. General familiarity does not establish engagement use. |
| `client_visibility` | The caller's `named`, `anonymized-by-industry`, or `implied` classification, subject to candidate permission. It never authorizes exposing a private client or implying direct employment. |

Keep the legal employer distinct from the client and preserve approved anonymized wording. The submission still needs an appropriate named or approved confidential display label; an index value of `implied` is not permission for a blank or invented engagement header.

Mark responsibility-only candidates `[RESPONSIBILITY — needs rewrite]` in working notes as the contract caller requests. A newly discovered item remains a proposal until the candidate confirms it. Save accepted corrections through the existing master/intake revision workflow, not by maintaining a competing library acceptance flag.

## Provenance and state boundaries

The authoritative master schema defines substantive IDs, source references, confirmation, disclosure, explicit unknown states, dates and metrics. Source locator IDs are scoped to their source; factual/source IDs remain stable. Do not invent a new schema here for any of those types.

`data/intake.json` alone owns questions, answers, coverage, conflicts and accepted revision/hash decisions. Rebuild the working index after a factual correction, disclosure change or accepted-view change. Never reuse an old index merely because its word count or skill list looks unchanged. Do not import a generated application as factual evidence.

The original index's persistence format, undocumented optional fields and any separate library serialization protocol are unspecified. This reference does not claim to recover them or require a new file.

## Derivation and call sites

- Base caller: [Phase 0, Library Build](../resume-tailoring.md#phase-0--library-build): immutable role fields, verbatim bullets, outcome/method/theme/keyword tags, cross-library tools and qualifications, style observations and title flags.
- Contract caller: [HONESTY_MODE, Contract Behavior](../resume-tailoring-contract-role.md#honesty_mode--contract-behavior): the four contract bullet fields and familiarity limits.
- Discovery provenance: [Phase 2.5, Experience Discovery](../resume-tailoring.md#phase-25--experience-discovery-optional-but-high-value) and [contract discovery](../resume-tailoring-contract-role.md#phase-25-override--experience-discovery-contract-specific).
- Factual authority: [candidate-context](../candidate-context.md#factuality-and-authority), [current structured fields](../../../docs/MASTER-RESUME.md#structured-fields), and [master library guide](../../../docs/MASTER-RESUME.md#library-and-checks).

Approved design derivation: `2026-11-21-master-resume-contract.md`, "One factual authority", "Common schema types", and "Employment and engagement record". The usable portable authority links above point to the current included guide and machine schema, not a claim that the missing library reference was recovered.
