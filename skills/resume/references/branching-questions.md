# Branching experience questions

Reconstructed support reference, 2026-11-21. The original question library was not recovered. These prompts operationalize the existing discovery phases and approved master-intake contract. Candidate-context factuality and disclosure, the workflow router, the authoritative intake ledger and applicable route-specific rules take precedence. This is a menu for real gaps, not a mandatory questionnaire.

## Start from what is already known

For new intake, first ask for the candidate's most complete master resume or career-history material as required by the [current master intake guide](../../../docs/MASTER-RESUME.md#comprehensive-master-resume-intake). Preserve and extract the complete source before asking the candidate to repeat information already supplied. For a ready application workflow, inspect the confirmed library, JD and Match Matrix first.

Ask a focused question or coherent small group, explain the requirement it would clarify, and save the answer through the existing intake flow. Check prior answers before asking again. A missing optional metric, a declined personal explanation or a private detail does not authorize guessing or an endless interview.

## Core branches

| Trigger in the material | Focused prompt | What the answer clarifies |
|---|---|---|
| A named but unexplained project | What does it do, who uses it, and what problem does it solve? What are its inputs and outputs? | Project context and relevance, rather than an impressive name alone. |
| Generic duty or team-level result | What did you personally decide, change or deliver? What belonged to colleagues? | Individual contribution and attribution. |
| A method or tool without context | Where and when did you use it? What did it enable, and was this work, coursework, practice or familiarity? | Actual use versus a skill-list claim. |
| Action but no result | What changed, what decision became possible, or how was the result checked? | Outcome and qualitative proof without inventing a number. |
| A number without its basis | What exactly was measured, over what period and scope, compared with what baseline? Is it personal or team attribution? | Metric definition, denominator where relevant, scope and ownership. |
| A proposed outcome outside the candidate's control | Did you recommend the change, implement it, or verify it after someone else implemented it? | Advisory output versus implementation or validated remediation. |
| Unclear employer/client relationship | Who legally employed you, who received the work, and which names or approved labels may appear publicly? | Employment identity, client attribution and permission. |
| Different titles or dates across sources | These sources disagree. Which value is accurate, and what precision is known? | A correction with both original values preserved. |
| Timeline overlap | Were these activities concurrent? What types of activities were they? | Legitimate concurrency without adding overlapping years. |
| Broad unexplained interval in the included career span | Was this another role, study, independent work or a break? A broad label or declined explanation is acceptable. | Coverage without requiring protected personal information. |
| Credential or education status unclear | Is it completed, in progress, active, expired or explicitly unknown? What dates are actually known? | Accurate qualification language. |
| Confidential material | What can be disclosed? Is there candidate-approved sanitized wording? | Permission before using a client, finding, metric or private artifact. |

Do not demand exact months when only years are known, reinterpret a break as employment, or treat a potential result as realized. Preserve `unknown`, `not_applicable` and `declined` answers and approved approximate dates using the current schema/ledger rules.

## Branch by the candidate's actual work

Use the following only when the confirmed background or JD makes the branch relevant. The examples are questions, not assumed experience or required resume sections.

- **Design or research:** What user decision or task was studied? Which research or prototype artifact did you produce? What changed after the work, and how was it checked?
- **Operations or service delivery:** Which process/control or service handoff changed? Who used the runbook, analysis or control? What supported observation shows the change worked?
- **Sales or customer work:** Which territory, account stage, customer problem or retention decision was yours? What is the period and attribution of any pipeline or revenue figure?
- **Engineering or automation:** What system or workflow did you build or change? What was deployed, adopted, tested or maintained, and what did each named tool contribute?
- **Leadership, mentoring or teaching:** What did the candidate personally decide or teach? Who used the artifact or practice, and what observable result followed?
- **Independent, academic, volunteer or open-source work:** What was the setting, contribution, artifact and result? Keep the context explicit; do not present practice or coursework as employment.

These branches derive from the base discovery triggers and the profession-specific examples in [application answers](../application-answers.md#conditional-domain-detail), not from an invented universal domain checklist.

## Contract engagement follow-up

The contract caller adds actual engagement context, named output, tools used in that engagement, client permission, dates and sensitivity. Capture its fields without making the security examples universal:

```text
[DISCOVERED] <proposed engagement title>
Type: <actual engagement type>
Deliverable: <artifact produced>
Environment: <confirmed engagement tools/platforms/languages>
Client: <permitted name or approved confidential label>
Scale: <supported scope>
Impact: <confirmed result, consequence or advisory outcome>
Dates: <actual known precision or explicit unknown>
NDA/Sensitive: <candidate's disclosure decision>
```

Ask whether a retest or follow-up occurred before claiming a fix. An environment item requires confirmed engagement use; general working familiarity alone cannot create that use.

## Conditional security branch

Use only when the JD/profile/evidence indicates security. Ask for the assessed system/service context, authorized scope, method, finding/control class, actual proof, supported consequence, delivery artifact and remediation/retest status. For cloud work, clarify the actual services/control families; for code review, the language/framework and developer-facing output; for detection work, the rule/playbook/pipeline and what it detects.

Accepted severity needs the actual severity and issuer. Public recognition/advisory references need confirmation. Do not request exploit payloads, credentials or confidential customer material to build a resume. "No scanner flagged it", production validation and successful retesting are factual claims to confirm, not suggested embellishments.

## Close the branch with a recorded disposition

An answer is a candidate statement, not automatic permission to publish or a completed master revision. Keep newly found experiences marked as discovered/proposed, preserve provenance, update the structured facts through the established correction flow, and obtain the required candidate confirmation. Re-run readiness when the accepted master/view changes.

If the candidate cannot supply a detail, record the explicit state. A supported qualitative outcome may be sufficient; an unsupported number must remain out. Keep unresolved factual conflicts visible and retain both source values until corrected. Do not silently resolve an explicit intake blocker merely because a different question would now be asked.

## Derivation and call sites

- Base caller: [Phase 2.5, Experience Discovery](../resume-tailoring.md#phase-25--experience-discovery-optional-but-high-value).
- Contract caller: [Phase 2.5 Override](../resume-tailoring-contract-role.md#phase-25-override--experience-discovery-contract-specific), including its extraction fields and follow-up prompts.
- Authoritative question/state behavior: [current intake questions](../../../docs/MASTER-RESUME.md#working-through-intake), [current structured fields](../../../docs/MASTER-RESUME.md#structured-fields), and [current intake guide](../../../docs/MASTER-RESUME.md#working-through-intake).
- Domain adaptation: [workflow domain branch](../resume-workflow.md#6-domain-branch) and [application-answer domain detail](../application-answers.md#conditional-domain-detail).
- Original interview trees, ordering, timing and any undisclosed stopping scores are unspecified. No new count or completeness threshold is imposed here.

The approved design `2026-11-21-master-resume-contract.md` supplied the "Definition and first request", "What each project or accomplishment needs", and "Gap questions and completeness" derivations. The base caller marks proposals `[DISCOVERED — not in original resume]`; the contract extraction uses `[DISCOVERED]`. These are working-note tags, not factual acceptance or public-disclosure permission.
