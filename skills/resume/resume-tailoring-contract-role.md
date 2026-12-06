---
name: resume-tailoring-contract-role
description: >
  Contract resume tailoring overrides for any profession.
  Called by resume-workflow after contract role-type is confirmed — do not trigger
  directly for end-user requests. Extends and overrides resume-tailoring; read
  resume-tailoring first, then apply everything here on top. Covers: VMS alignment,
  three-placement rule for Must Have terms, Environment lines, contract bullet gate,
  deliverable-verb writing, dossier rules, government proposal resume, and
  pre-submission checklist. If resume-workflow is unavailable, trigger this skill
  when explicit contract signals are present: "contract role", "staffing agency",
  "C2C", "W2 contract", "VMS", "requisition", "temp role", "contract-to-hire".
---

# Resume Tailoring — Contract Role

Contract hiring is a different pipeline from direct-hire. It runs on speed, exact fit,
and algorithmic screening — staffing agency ATS databases, Vendor Management Systems
(VMS) that parse and score resumes against requisitions, and hiring managers who see
AI-generated summaries before they open the file.

This skill overrides and extends `resume-tailoring`. Every phase below either replaces
or adds to the equivalent phase in that skill. Anything not explicitly overridden here
follows the base skill as written.

Before reading this file, follow `candidate-context.md`, run
`node candidate-context.mjs --json`, and read `cv.md`, `config/profile.yml`,
`config/documents.yml`, the JD, and applicable evidence/story sources.

---

## What's Fundamentally Different in Contract Hiring

**Three simultaneous screening layers — all must pass:**

1. **ATS / VMS parse layer** — Fieldglass, Beeline, Magnit, and similar platforms
   extract structured data from your resume and score it against the requisition.
   Fieldglass weights Skills, Industry Experience, Work Experience, and Qualifications
   as separate scoring categories and assigns match badges (Best Match → No Match).
   A "No Match" badge means non-submission. A low-score badge means non-submission.

2. **Recruiter keyword search** — Before a human reads your resume, they search their
   ATS database using Boolean strings built from the JD. Quoted exact phrases matter:
   `"Burp Suite"` returns only resumes containing those exact words in that order.
   A synonym does not match. A paraphrase does not match.

3. **Hiring manager resume insights** — Beeline and similar VMS platforms surface
   AI-generated bullets to the hiring manager before they open the resume: relevant
   skills, aligned experience, notable achievements, and missing qualifications/risks.
   Write so that AI summary captures the right four signals accurately.

**Initial screening time is still short — even on multi-page contract resumes.**
F-pattern scanning applies: most fixations land at the top and left. The first third
of the first page determines whether the recruiter keeps reading.

**Contract hiring buys defined outcomes, not job descriptions.** Every bullet must
describe a deliverable shipped in a specific environment. "Responsible for X" is a
job function description. "Delivered X report identifying Y findings in Z environment"
is a contract-shaped statement.

---

## Three Resume Artifacts — Pick One Before Writing

Establish which artifact is being built before any content decisions are made.

**Type 1 — Submission Resume** (default for this skill)
**3–6 pages. Target range — never under 3, never over 6.** Skills-first. Tuned for VMS scoring, Boolean discoverability, and full engagement depth. Contract hiring managers expect comprehensive coverage; a 1–2 page contract resume signals a junior candidate or incomplete history. See Content Triage below for page enforcement rules.

**Type 2 — Master Contract Dossier** (internal, never submitted directly)
3–6 pages. Full engagement log with all contracts, environments, tooling, and
deliverables. Purpose: produce targeted submissions fast and answer recruiter
questions without inventing details. See Dossier Rules section below.

**Type 3 — RFP / Key Personnel Resume** (government proposal pipelines only)
Follows the solicitation template exactly. Page limits, required fields (clearance,
citizenship, commitment period, supervisor contacts), and structured project entries
are all mandatory. Never modify a government-provided template. See Government
Proposal Resume section below.

If the user doesn't specify, default to Type 1 and confirm before proceeding.

---

## Pre-Flight — Contract Additions

**If arriving from `resume-workflow`:** items 1–4 (JD, resume, company, role title, batch vs. single) were already collected. Confirm only the contract-specific items below.

**If triggered directly:** first confirm items 1–4 from `resume-tailoring` Pre-Flight, then confirm these:

**5. Channel type:**
- Commercial contract via staffing agency or VMS
- Government proposal / key personnel resume for an RFP
- State or procurement template (fixed format, do not modify)

**6. Page limit:** Commercial = **3–6 pages** (target range — never under 3, never over 6). Government proposal = follow solicitation (commonly 3–5; DOE example caps at 5). USAJOBS federal = 2 pages (platform-enforced). State procurement = fixed template, page count set by form.

**7. Special required fields:** Clearance level, citizenship, commitment period,
supervisor contacts? (Government proposal only — ask if channel type is RFP.)

**8. Client confidentiality:** Can engagement clients be named, or must they be
anonymized (e.g., "Confidential — Financial Services")?

If channel type is government proposal or state procurement: stop, ask for the
solicitation or template, and follow it exactly. That format overrides everything else.

---

## HONESTY_MODE — Contract Behavior

**The session HONESTY_MODE state is set by `resume-workflow` at routing time. This section defines how that state operates on the contract path. Do not redefine the binary here — read the state that was already announced and apply it.**

**Contract default is CONFIRMED-BRIDGE.** Exact JD terminology may be placed in
Summary, Skills, or an Environment line only after the candidate confirms real working
familiarity. Factuality never turns off.

**If the user flipped HONESTY_MODE to ON before this session:** apply strict truth-preservation throughout. No bridging. Gaps flagged in the Match Matrix. Cover letter may address them. Skip the bridge protocol entirely.

---

**What CONFIRMED-BRIDGE means on the contract path:**

Contract pipelines run algorithmic screening. A resume missing a JD Must Have term — even if the candidate has genuine familiarity — will be filtered before a human sees it. The contract path allows bridging that gap only by inserting the confirmed term into
the Skills section, Summary, or an applicable Environment line.

**What OFF does NOT change — these are immutable regardless of HONESTY_MODE:**
- Employer names, job titles, employment dates, education, certifications — factual identity fields
- Metrics and finding counts that appear in cv.md — never inflate existing numbers
- Certifications or clearances the candidate does not hold

**Bridge protocol — for each Must Have gap at Checkpoint 2:**

1. Flag the missing term at Checkpoint 2 in the Submission Risks row.
2. Ask: *"The JD requires [exact term]. I don't see it in your library. Do you have working familiarity with it — even basic exposure? If yes, I'll insert it into Skills and Summary to close the VMS gap."*
3. If the candidate confirms familiarity: insert the exact JD phrase into Skills and
   Summary. Add it to an Environment line only when the candidate confirms it was used
   in that engagement.
4. Mark the insertion in working notes as `[HONESTY_MODE bridged: user confirmed familiarity]`.
5. If no backing bullet or confirmed engagement use exists, keep the term out of
   Experience and record it as a submission risk.

**Three-Placement Rule applies to bridged terms:**
Summary + Skills + Environment line. If no bullet exists, Environment line counts as placement 3.

**No fabrication:** Never create a project, deliverable, environment, engagement,
metric, client story, responsibility, or bullet without evidence. A confirmed skill term
does not prove a specific use. Unsupported Must Haves remain submission risks.

**User override mid-session:** The user can flip HONESTY_MODE at any time. Honor immediately, announce the change, carry the new state forward. Do not silently revert.

---

All base library tagging from `resume-tailoring` applies. Read `references/library-schema.md`
for the base schema. Add these contract-specific fields to each bullet:

```json
{
  "engagement_type": "assessment | code-review | architecture-review | advisory | tooling-build | detection-engineering | incident-response | compliance-audit",
  "deliverable": "report | PoC | rule-set | playbook | remediation-guidance | architecture-diagram | risk-register | automation | executive-summary",
  "environment_stack": ["AWS IAM", "Burp Suite Pro", "Python", "Semgrep"],
  "client_visibility": "named | anonymized-by-industry | implied"
}
```

The `environment_stack` field feeds the Environment line — extracted separately from
bullet text, never embedded in the bullet itself.

Mark any bullet that describes a responsibility without a deliverable:
`[RESPONSIBILITY — needs rewrite]`. These will not survive the contract bullet gate.

---

## Phase 1 Override — Research + VMS Intelligence

All base research from `resume-tailoring` applies. Add:

**Exact-phrase extraction for Boolean matching:**
For every Must Have skill in the JD, record the exact phrase as written — not a
synonym, not a paraphrase. That string is what recruiter Boolean searches are built
from. Note whether it appears in Skills AND in at least one bullet or Environment line.

**VMS scoring category mapping:**
Map each JD requirement to the Fieldglass scoring category it addresses:
- Skills (tools, technologies, domain knowledge)
- Industry Experience (client verticals, regulated environments)
- Work Experience (role titles, scope, seniority signals)
- Qualifications (certifications, education, clearance)

Flag any Must Have requirement with no library match. These are submission risks
surfaced at Checkpoint 2.

**Conditional security preset:**
Use the following sparse-JD defaults only when the JD/profile/evidence indicates
security. They are research prompts, never automatic candidate claims.

| Domain | Default Must-Have Terms |
|---|---|
| AppSec / Secure SDLC | Burp Suite, OWASP, SAST, DAST, Semgrep, threat modeling, secure code review, STRIDE, penetration testing |
| Cloud Security / AWS | AWS, IAM, CloudTrail, GuardDuty, S3, Lambda, Terraform, CSPM, ScoutSuite, CIS Benchmarks |
| Penetration Testing | Burp Suite, Nmap, Metasploit, OWASP Top 10, CVSS, Python, Kali Linux, OSCP, red team |
| Detection / SIEM | Splunk, detection engineering, correlation rules, triage playbook, incident response, SIEM |
| AI / LLM Security | prompt injection, MITRE ATLAS, RAG pipeline, LLM threat modeling, AI attack surface |

**Produce a VMS Alignment Table** alongside the Role Intelligence Summary:

```
VMS ALIGNMENT TABLE — [Company] [Role]
Must-have term     | In Summary | In Skills | In Bullet (proof) | In Env Line
─────────────────────────────────────────────────────────────────────────────
[term]             |    Y/N     |    Y/N    |       Y/N         |    Y/N

Scoring category gaps: [any Fieldglass category with no coverage]
Submission risks:       [Must Haves missing from library entirely]
```

Target: every Must Have term confirmed in at least two of the four columns.
A term only in Skills with no bullet or environment proof is a low-confidence signal.

---

## Phase 2 Override — Template and Section Order

**Default template:** `consulting` (from the template table in `resume-tailoring` Phase 2).
Skills appear before Experience — matches VMS scoring priority. Override to
`industry-standard` only for embedded engineering positions with long tenure and
no staffing agency layer.

**Title line rule:** Use the exact role title from the requisition — not a
standardized equivalent. VMS systems and Boolean searches match on the exact
title string. "Application Security Engineer" and "AppSec Engineer" are different.

**HEADER LOCATION — HARD RULE:**

```
Use `context.header.location`, which applies the configured candidate/target/omit
policy. Do not substitute a remembered city or choose a location based on proximity.
```

**Hard rules — no exceptions:**
- Do not write `"Remote"` unless it is the explicit configured header value.
- Mention relocation only when the current profile and task require it.
- Never copy the location from a prior resume — derive it fresh from the current JD every time
- The location value speaks for itself; no explanatory phrase is needed or allowed

**Contract section order (consulting template) — CANONICAL ORDER, must match resume-layout-contract exactly:**
```
Header -> Summary -> Skills -> [context.evidence.title] (if included) -> Experience ->
Certifications -> Education -> Projects
```

**Skills immediately after Summary — hard rule.** Skills must be the second section
after Summary, before the configured evidence section and before Experience. This is
the VMS scoring priority order.

The Environment line is an inline element within each Experience block — not a
section. See Engagement Header Format below.

---

## Checkpoint 2 — VMS Alignment Review (Contract — replaces base Checkpoint 2)

> **Run after Phase 3 matching, before Phase 4 writing begins.**
> **This replaces the base `resume-tailoring` Checkpoint 2 entirely on the contract path.**
> Do not show the base skill's Match Matrix separately — it is embedded here as item 1.

Present to the user:

**1. Match Matrix** (confidence tiers from `references/matching-strategies.md`,
with VMS placement column added):

| JD Requirement | Best Library Match | Score | Tier | VMS Placement | Action |
|---|---|---|---|---|---|
| [requirement] | [bullet or skill] | [%] | G/Y/R | Summary/Skills/Bullet/Env | use / reframe / gap |

Tiers: Green = 90-100% direct match. Yellow = 65-89% reframeable. Red = under 65% gap.

**2. VMS Alignment Table** — full view with Y/N per column per Must Have term

**3. Submission risks** — any Must Have term with no library match, listed explicitly

**4. Engagement type coverage** — which engagement types the JD implies vs. which
are in the library

Get explicit user approval before writing. For any Red gaps in Must Have terms:
ask whether to flag in cover letter, probe in discovery first, or proceed with the
gap noted. Never silently omit a hard requirement without flagging it.

---

## Phase 2.5 Override — Experience Discovery (Contract-Specific)

All base discovery from `resume-tailoring` and `references/branching-questions.md`
applies. Add these per engagement:

- Client environment: cloud (which provider / which services), on-prem, hybrid?
- Tools specifically in scope for that engagement?
- Named deliverable at end: report, runbook, PoC, rule set, remediation guidance,
  architecture diagram, executive summary?
- Retest or follow-up? Finding confirmed fixed?
- For cloud/AWS: which services, which control families?
- For AppSec/code review: language, framework, developer-facing artifact?
- For detection engineering: what was delivered — rule set, playbook, pipeline, dashboard?

**Engagement extraction format:**

```
[DISCOVERED] {Short engagement title}
  Type: {assessment | code-review | detection | tooling | advisory | ...}
  Deliverable: {report | PoC | rule-set | playbook | ...}
  Environment: {tools, cloud services, languages}
  Client: {named | "Confidential - Industry"}
  Scale: {scope signal}
  Impact: {outcome or consequence prevented}
  Dates: {approx}
  NDA/Sensitive: {yes / no / partial}
```

---

## Phase 4 Writing Standards — Contract Overrides

Everything in `resume-tailoring` Writing Standards applies — including the banned punctuation rules (em dash `—` banned everywhere, double hyphen `--` banned everywhere, space-hyphen-space ` - ` banned as clause connector). Those rules carry over to all contract output without exception. The following overrides and additions are specific to contract output.

---

### Three-Placement Rule for Must Have Terms

Every Must Have term from the JD must appear in exactly three places:

1. **Summary** — fit thesis; VMS parses this first
2. **Core Skills section** — primary Boolean search surface; exact phrase required
3. **At least one bullet or Environment line** — proof of use, not just listing

A term in Skills only with no bullet or Environment proof is a low-confidence VMS
signal. Lock all three placements before finalizing.

---

### Contract Bullet Formula

**Deliverable verb + asset/system + environment/tooling + security problem + result**

**Deliverable verbs** (signal "a thing was shipped" — prefer in contract output):
Delivered, Authored, Built, Produced, Wrote, Configured, Deployed, Developed,
Generated, Published, Submitted, Completed, Instrumented, Hardened, Profiled

**Activity verbs** (weaker in contract context — avoid unless no deliverable verb fits):
Performed, Conducted, Participated, Assisted, Supported, Helped, Ran, Managed

**BANNED verbs and phrases — zero tolerance in bullets and summary:**
- "Worked with" — replace with a deliverable: "Delivered log review reports using Splunk..."
- "Familiar with" — remove entirely or reframe as scope: "Validated X controls using..."
- "Applied [framework]" — reframe as deliverable: "Validated 14 IAM Mandatory Test Cases against..."
- "Responsible for" — reframe as ownership + outcome
- "Involved in" — reframe as named deliverable
- "Assisted with" — reframe as your specific output from that activity
- "Helped with" — same as above

These phrases describe activities or passive familiarity. Contract hiring buys defined outputs.
A bullet that opens with any banned phrase fails the contract bullet gate at question #1.

For advisory and consulting engagements: design-framing verbs signal deliverable
thinking in client-facing contexts — Designed, Advised, Reviewed, Recommended,
Architected, Proposed. See `references/action-verbs.md` for the full security verb
library and context guidance.

**Conditional security named deliverables:** Apply this list only when the
JD/profile/evidence indicates security. For other professions, derive equivalent
named deliverables from the actual domain and require those in the same way.

- Penetration test report / assessment report
- Proof of concept (PoC)
- Remediation guidance / fix recommendations
- Semgrep / CodeQL rule set
- Threat model / abuse case documentation
- Secure code review findings
- Detection rule set / correlation rules
- Triage runbook / playbook
- Risk register / prioritized findings list
- Architecture diagram / design review output
- Developer checklist / secure patterns guide
- IaC guardrails / policy-as-code
- Executive summary / client-facing deliverable

**Contract bullet gate — four questions before any bullet is finalized:**
1. Does it name a domain-relevant deliverable (a thing produced, not an activity
   performed)?
2. Does it name the environment or tooling in context, not just in the Skills list?
3. Does it state scope or outcome (finding count, severity class, system name, what changed)?
4. Could a recruiter read this and extract it as proof of a Must Have JD skill?

Fail #1 and #2 together: rewrite. No exceptions.

---

### Conditional security preset — contract bullet requirements

Apply this section only when the JD/profile/evidence indicates security. For every
other profession, derive equivalent deliverables, environments, methods, outcomes, and
quality signals from the actual domain. Each security domain maps to patterns in
`references/impact-examples.md` — use those as structure templates.

---

**Penetration Testing Engagements**

A contract-ready pentest bullet must include:
- Target scope (web apps, APIs, cloud, internal network)
- Tooling actually used (Burp Suite, Nmap, custom scripts — not "various tools")
- Finding class (authZ, injection, SSRF, IDOR, privilege escalation)
- Delivery artifact (report, PoC, retest validation, remediation guidance)
- Counts or severity if shareable (N findings, critical/high/medium split)

Use Pattern 1 (No-Scanner Finding) when discovery was manual with no tool signal —
strongest contract differentiator. Use Pattern 2 (Exploit Chain) when the finding is
multi-step — the chain IS the engagement value.

Taxonomy signals that increase contract credibility: OWASP Top 10 category, CWE class,
CVSS score — used in findings context, not as keyword padding. "Identified IDOR (OWASP
A01) across 12 API endpoints" is credible signal. "Experienced in OWASP" is not.

---

**AppSec and Secure SDLC Work**

Name the artifact. Contract AppSec bullets must reference at least one of:
- Threat models and abuse cases
- Secure code review findings with patch guidance (line-level references where possible)
- SAST/DAST pipeline changes (rule sets, integrations, what they now catch)
- Developer enablement assets (checklists, secure patterns guides)
- Semgrep / CodeQL rules authored from a discovered finding

Use Pattern 3 (SAST-Plus-Manual) when manual review found what the tool missed.
Use Pattern 7 (Detection Rule Authorship) when a finding led to a systematic rule —
the manual-to-systematic pipeline is a strong SDLC contract differentiator.

Reference NICE Framework language for enterprise clients or government-adjacent roles.

---

**Cloud Security Assessments**

A contract cloud security bullet must include:
- Cloud scope: accounts, regions, services (name them — IAM, S3, Lambda, CloudTrail,
  GuardDuty — exact service names are VMS keyword matches)
- Control families: identity, logging, network exposure, data protection
- Evidence method: config review, live testing, enumeration, IaC review
- Deliverable: risk register, prioritized remediation plan, IaC guardrails, findings report

Use Pattern 5 (Scale + Complexity Signal) to establish the work was not a lab exercise.
"Multi-account AWS environment" and "production service code, not documentation review"
are the complexity signals that distinguish contract-credible cloud work from cert labs.

---

**WAF / CDN and Edge Security**

Bullets must include:
- What was protected (app tier, traffic class, specific endpoints)
- What threats (DDoS, bot abuse, credential stuffing, injection, scraping)
- What controls (rule tuning, rate limiting, challenge config, allowlisting)
- What changed (reduction in abuse traffic, improved availability, false positive rate)

---

**SIEM / Detection Engineering and Incident Response**

Sell detection content as named deliverables:
- Correlation rule sets (how many, what threat classes)
- Triage playbooks (for what incident types, used by whom)
- Enrichment pipelines (what data sources, what context they add)
- Dashboards (for which stakeholders, what decisions they enable)

Use Pattern 7 (Detection Rule Authorship) for any finding-to-rule pipeline.
Evidence vocabulary from `references/impact-examples.md` — "confirmed with working PoC",
"no scanner flagged it", "validated against live production" — strong signals in
detection engineering contracts.

---

### Environment Line — Required Per Engagement

Every experience block must have a plain-text Environment line immediately before
the bullets. Not a heading — a single line:

```
Environment: AWS (IAM, CloudTrail, Lambda), Burp Suite Pro, Python, Semgrep, GitLab CI
```

**Why mandatory:** VMS systems extract skills and match to requisitions. A tool in a
bullet may be parsed as context. A tool in an Environment line is an unambiguous skill
signal. It also surfaces exact tool names for Boolean search without stuffing bullets.

**ATS safety:** Plain text only. No table, no box. Tables and complex layouts cause
content to scatter or be lost during ATS parsing.

**Order within the line:**
1. Cloud platform + key services (AWS (IAM, S3, Lambda), GCP, Azure, on-prem)
2. Security tooling named in the JD first (Burp Suite, ScoutSuite, Semgrep, Nmap)
3. Languages and frameworks
4. SIEM, CI/CD, ticketing if present

Max one line. Compress if it wraps past two lines.

**Schema addition for `resume-layout-contract` intake:**
```yaml
environment_line: "AWS (IAM, CloudTrail), Burp Suite Pro, Python, Semgrep"
```
Rendered as a plain non-bulleted paragraph in #555555 italic, indented to bullet level,
immediately before the first bullet of that engagement.

---

### Professional Summary — Contractor-Optimized

**Contract summaries are 10-15 impact-first bullets. NOT a prose paragraph — NEVER a prose paragraph. This is a hard rule that overrides everything else in this skill and in `resume-tailoring`.**

Each bullet is rendered at 10pt (`SUM_SIZE = 20` in the layout constants). One bold keyword per bullet, placed at the strongest evidence point.

**IMPACT-FIRST — HARD RULE:** The first 4 words of every bullet must state an outcome, a finding, a delivery, or a scale signal. This means the bullet must open with a number, a scope signal, or the name of something produced. It must NEVER open with an activity description, a role claim, or a capability statement.

**Summary bullet opener test — apply to every bullet before finalizing:**

| Opener pattern | Status | Example |
|---|---|---|
| Number or count | ✅ PASS | "100+ vulnerability findings across..." |
| Named deliverable | ✅ PASS | "Semgrep detection rules integrated into CI/CD..." |
| Severity/scope signal | ✅ PASS | "20+ high-severity findings confirmed with working PoC..." |
| Starts with "Delivered" | ✅ PASS | "Delivered manual DAST across six production applications..." |
| Starts with "[N]+ years" | ❌ FAIL — rewrite | Strip experience framing; lead with what was produced |
| Starts with "Experienced in" | ❌ FAIL — rewrite | Not a deliverable; reframe as scope signal or finding count |
| Starts with "Familiar with" | ❌ FAIL — rewrite | Signals a gap, not a capability; remove or reframe |
| Starts with "Worked with" | ❌ FAIL — rewrite | Activity verb; replace with deliverable or outcome |
| Starts with "Applied" + framework name | ❌ FAIL — rewrite | Reframe as: "Validated [N] controls against NIST 800-53..." |
| Starts with "OSCP certified" | ❌ FAIL — rewrite | Credentials belong in Certifications; Summary is evidence only |

**BANNED OPENER PHRASES in summary bullets — zero tolerance:**
- "[N]+ years [of/in/with]..."
- "Experienced in..."
- "Familiar with..."
- "Worked with..."
- "Applied [framework]..."
- "Certified in..."
- "Strong background in..."
- "Knowledge of..."
- Any phrasing that describes the candidate rather than what they produced

The summary is the primary VMS keyword surface. Every Must Have term from the JD must appear here verbatim, bolded at least once across the 10-15 bullets. Recruiters and VMS systems parse the summary before anything else.

**Structure — write bullets in this order:**

1. **CI/CD / pipeline bullet:** What was built into pipelines — tools, gate types, automation scope
2. **Container/infrastructure bullet:** Docker, Kubernetes, ECS — what was enforced or validated
3. **Cloud platform bullet:** AWS/GCP/Azure services, IAM, scale signals
4. **Scripting/automation bullet:** Python, Bash, custom tooling — what it produced and who uses it
5. **Discovery depth bullet:** Findings count, severity, manual-only discoveries, no-scanner finds
6. **Mentoring/enablement bullet:** Security Champions, developer training, team impact
7. **Delivery/reporting bullet:** Reports, PoCs, runbooks, remediation guidance produced
8. **Agile/SDLC bullet:** Sprint cadence, cross-team collaboration, delivery velocity impact
9-15. **Additional keyword bullets as needed:** One or two JD Must Have terms per bullet, stated as a concrete capability or deliverable. Fill every remaining Must Have gap not yet covered.

**VMS alignment rule:** Every single Must Have term from the JD must appear verbatim in at least one summary bullet. Synonyms do not match Boolean searches. A term missing from the summary is a VMS scoring gap regardless of Skills coverage.

**Format:** Bullet list rendered with `sumBullet()` helper at 10pt. Justified alignment. One bold keyword per bullet max — bold the JD Must Have term, not a generic word. Impact-first: outcome before method, finding before activity, delivery before process.

**SKILLS section placement — hard rule:** Skills must appear as the section immediately following Summary in every contract-submission resume. No section may be placed between Summary and Skills. See layout template order.

---

### Summary Opener Audit — MANDATORY BLOCKING GATE

**Run this before handing the schema to `resume-layout-contract`. Do not proceed until every bullet passes.**

After drafting all 10-15 summary bullets, print this block — one line per bullet:

```
SUMMARY OPENER AUDIT
Bullet 1:  "[first 6 words]..."  → PASS / FAIL: [reason if fail]
Bullet 2:  "[first 6 words]..."  → PASS / FAIL
Bullet 3:  "[first 6 words]..."  → PASS / FAIL
...
Bullet N:  "[first 6 words]..."  → PASS / FAIL

Result: N/N PASS — [PROCEED / HALT: rewrite bullets N, N before continuing]
```

**HALT condition:** If any bullet is FAIL, rewrite it before printing the schema. Do not hand off a schema containing a failing summary bullet. There is no exception path — the audit must show all PASS before proceeding.

**PASS criteria per bullet (same as the opener test table above):**
- Opens with a number, count, or scope signal → PASS
- Opens with a named deliverable → PASS
- Opens with a severity/finding signal → PASS
- Opens with a deliverable verb (Delivered, Authored, Built, Produced...) → PASS
- Opens with any banned phrase → FAIL (see banned opener list above)
- First 4 words describe the candidate rather than an output → FAIL

---

### Core Technical Skills — Contract Rules

**Exact phrase discipline:** Match the exact string recruiters search for.
"Burp Suite Pro" not "Burp." Spell out both full name and abbreviation on first use.

**SKILLS COMPLETENESS — HARD RULE:** Every single Must Have term from the JD must appear in the Skills grid, verbatim, exactly as written in the JD. This is non-negotiable. Before finalizing Skills:
1. Pull the Phase 1 Top 10 Keywords table.
2. Check every term against the Skills grid one by one.
3. Any term missing from Skills is a submission blocker — add it to the most relevant category before proceeding.
4. No term may be paraphrased, consolidated, or omitted. "GitLab CI/CD" in the JD means "GitLab CI/CD" in Skills — not "CI/CD pipelines", not "GitLab".
5. Preferred/nice-to-have JD terms should also appear in Skills if the candidate has any familiarity (HONESTY_MODE OFF: confirmed familiarity → include; HONESTY_MODE ON: only include if in library).

**SKILLS SECTION PLACEMENT — HARD RULE:** Skills must be the section immediately following Summary in every contract-submission resume. The order is: Summary → Skills → (rest of resume). No section may be inserted between Summary and Skills. This overrides any prior ordering rule in this skill or in `resume-tailoring`.

**Controlled density:** Every tool in Skills must also appear in at least one bullet or Environment line. Skills-only listing = low-confidence VMS signal.

**Domain grouping:** Group by domain to match VMS scoring categories (Skills, Cloud, Frameworks, Qualifications). Not alphabetical. Not a flat list.

---

### Configured evidence — context label rules

The context label (right-aligned, muted, rendered in the right cell of the finding's two-column header row) must contain the company name or place name where the work was done — and NOTHING ELSE.

**BANNED context patterns — zero tolerance:**
- `Northwind Studio / Client Project` → use `Northwind Studio`
- `Blue Maple Labs / Internship` → use `Blue Maple Labs`
- `Contoso Cooperative / Separate Engagement` → use `Contoso Cooperative`
- `[Company] / [any descriptor]` → strip everything after the `/`
- `[Company] — [any descriptor]` → strip everything after the `—`
- `[Company] ([context note])` → strip the parenthetical
- Any phrase containing: Assessment, Engagement, Project, Role, Contract, Consulting, Advisory, Client Work, Assignment, Internship, Work, Context

**Acceptable context values:**
- `Northwind Studio` — company name only
- `Blue Maple Labs` — company name only
- `Contoso Cooperative` — organization name only
- `Confidential - Regulated Industry` — acceptable supported anonymized form

**Why:** The context label signals where the finding happened. Engagement type, role context, and project descriptors are noise that distracts from the finding itself and can look defensive. The company name alone is sufficient — the hiring manager reads the finding title and bullets, not the label qualifier.

---

### Engagement Header Format

```
[Client Name or "Confidential - Industry"]         [City, State / Remote]
[Role Title - exact as engaged]                     [Mon YYYY - Mon YYYY]
Environment: [plain-text tool/platform line]

  * [Deliverable verb + asset + environment proof + outcome]
  * [Bullet 2]
  * [Bullet 3]
```

**Client naming:** Name if publicly known and permitted. Use "Confidential - [Industry]"
if NDA'd. Never leave blank.

**Bullet count:** 5-8 per engagement on a Submission Resume. Fewer than 5 on a recent engagement signals thin coverage and will not reach the 3-6 page target. Use all available evidence — findings, tooling, deliverables, scope signals — before compressing.

---

## Pre-Submission Checklist

Run as pass/fail before every submission.

**Fit and findability:**
- [ ] Resume title matches the requisition title exactly
- [ ] **Header location equals `context.header.location`** and is not copied from a prior role.
- [ ] **Summary is a bullet list at 10pt — NOT prose.** 10-15 impact-first bullets. `sumBullet()` helper used. One bold keyword per bullet.
- [ ] **Summary Opener Audit completed and all bullets PASS** — audit block printed, no FAIL bullets present. Schema was not handed off until audit showed all PASS.
- [ ] All JD Must Have terms appear verbatim in summary bullets
- [ ] **Skills section is immediately after Summary** — nothing between them. Hard rule.
- [ ] **Every JD Must Have term present in Skills verbatim** — verified against Phase 1 Top 10 table one by one. Zero omissions.
- [ ] Every Must Have term also in at least one bullet or Environment line
- [ ] Every engagement has a plain-text Environment line

**Content quality:**
- [ ] Every bullet names a deliverable (not an activity)
- [ ] 5-8 bullets per engagement (recent); minimum 3 for oldest engagements
- [ ] Each bullet has at least one of: scope, metric, tool named in JD, observable outcome
- [ ] No responsibility-only language ("responsible for", "worked on", "supported")
- [ ] **No banned opener phrases** — "worked with", "familiar with", "applied [framework]", "experienced in", "knowledge of" — anywhere in bullets or summary. Rewrite with deliverable verb.
- [ ] Client name or "Confidential - [Industry]" on every engagement
- [ ] Domain-specific bullet requirements met; use the conditional security preset
      only for security roles.
- [ ] **Configured evidence context labels contain supported company/place/project names
      only** — no invented descriptors.

**Parsing safety:**
- [ ] Single-column layout, no tables in content areas, no text boxes
- [ ] No critical contact info in headers or footers
- [ ] File is .docx, under 2MB, no embedded images
- [ ] Standard section labels used
- [ ] **No em dashes (`—`) anywhere** — bullets, summary, headings, environment lines. Zero tolerance.
- [ ] **No double hyphens (`--`) anywhere** — not in dates, not in headings, not in body text. Zero tolerance.
- [ ] **No space-hyphen-space (` - `) as a clause connector** in body text — use semicolon only.

**Government proposal only:**
- [ ] Solicitation template used unmodified
- [ ] All required fields present
- [ ] Within page limit
- [ ] Letters of commitment prepared separately

---

## Content Triage — Contract Version

**Target: 3–6 pages. This is the target range.**
- Under 3 pages = signals thin history or incomplete coverage. Add bullet depth, expand Environment lines, include all relevant engagements.
- Over 6 pages = trim using the tier order below.

**If under 3 pages — expand before submitting:**
- Add bullet depth to recent engagements (up to 6-8 bullets per role)
- Add Environment line detail (expand tool list)
- Include Projects section if any are JD-relevant
- Expand Skills section with full domain groupings
- Include all certifications with full names and issuers

**If over 6 pages — trim in this exact tier order:**

```
Tier 1 - Cut first (no signal loss):
  * Compress summary to 10 sentences (from 15)
  * Education: degree + institution + date only

Tier 2 - Cut next:
  * Projects section entirely
  * Individual project entries (least JD-relevant first)
  * Oldest engagement: compress to Environment line + 3 bullets

Tier 3 - Trim engagement bullets:
  * Recent engagement: protect minimum 5 bullets — never below 5
  * Mid engagement: reduce to 4 bullets minimum
  * Oldest engagement: 3 bullets minimum — never zero, never Environment line only

Tier 4 - Last resort:
  * Remove one certification (never one named in JD)
  * Remove the lowest-value Skills category that is not required by the JD
```

File requirements: .docx, under 2MB, single-column, no tables or text boxes in
content areas.

---

## Dossier Rules — Type 2 (Master Contract Dossier)

Internal reference document, never submitted directly. Powers all future Submission
Resume generations.

**Structure:**
```
Header (same as submission resume)
Summary (5-6 lines; no page pressure)

For each engagement (reverse chronological):
  [Client Name]                          [City / Remote]
  [Role Title]                           [Mon YYYY - Mon YYYY]
  Engagement type: [assessment | code-review | advisory | ...]
  Deliverable(s): [list all artifacts produced]
  Environment: [full tool/platform line (no compression needed)]

  * 6-8 bullets; full detail on every finding, tool, outcome
  * Include context bullets that would be cut in Submission Resume triage
  * Include scope, methodology, client environment details
  * Include retest outcomes and remediation follow-through
  * Include tooling built or adapted for that engagement

Skills (full: all tools, all domains, no density limit)
Certifications (all, including in progress)
Education (full)
Projects (all relevant)
```

**Rules:**
- Environment line mandatory on every engagement, same format
- Bullet count: 6-8 per engagement
- No page limit; source document, not a submission
- Update after every engagement before details fade
- The Dossier is the answer to every recruiter question about past environments
  and deliverables without improvising on the fly

---

## Government Proposal Resume — Supplemental Rules

Only applies when channel type = government proposal / RFP.

**Required fields (verify against solicitation):**
- Clearance level (or "Ability to obtain [level]")
- Citizenship
- Commitment period / availability date
- Supervisor name and contact per engagement (last 10 years typically)
- Degree, institution, date
- Each certification: full name, issuer, date

**Format rules:**
- Follow solicitation template exactly. Do not reorder or add sections.
- Adhere to stated page limit. Letters of commitment are separate.
- Past tense, first person, active voice.
- For each engagement: scope/size, specific role, duration, full-time vs. part-time.

**Signals that win proposal evaluation:**
- Recognizable government agency or major prime as a client name
- Clearance at or above SOW requirement
- Certifications explicitly named in the SOW
- Project entries mirroring the contract's scope: same services, same control families,
  same assessment types
- NICE Framework, NIST CSF, or FedRAMP terminology where accurate

---

## Integration Map

```
resume-tailoring (Phases 0-3)    -> library build, research, template, content matching
resume-tailoring-contract-role   -> VMS alignment, three-placement rule, Environment
                                    lines, bullet gate, domain writing, Checkpoint 2,
                                    Dossier, pre-submission checklist
resume-layout-contract (Phase 4)  -> DOCX rendering, ATS formatting, file naming
```

**References used by this skill:**

| File | When |
|---|---|
| references/library-schema.md | Phase 0: extend with contract fields |
| references/branching-questions.md | Phase 2.5: engagement discovery |
| references/matching-strategies.md | Checkpoint 2: Match Matrix and confidence tiers |
| references/action-verbs.md | Phase 4: deliverable vs. activity verb selection |
| references/impact-examples.md | Phase 4: domain bullet patterns (Patterns 1-7) |
| references/ats-keywords.md | Phase 1: keyword defaults when JD is sparse |

---

## Error Handling — Contract-Specific

- **No Environment line extractable:** Ask directly. Do not infer or omit.
- **Client name unknown:** Ask: named, anonymized, or implied. Never blank.
- **Government proposal with no solicitation:** Stop. Format compliance is mandatory.
- **Bullet has no deliverable:** Tag [RESPONSIBILITY - needs rewrite], ask what was produced.
- **Must Have term missing from library:** Surface at Checkpoint 2. Run the
  confirmed-bridge protocol. If familiarity or engagement use is not confirmed, keep it
  as a gap. A fabricated bullet is never allowed.
- **File size risk:** Warn before delivery. VMS parsers fail above ~2.5MB.
- **Dossier requested, no engagement history:** Run full Phase 2.5 discovery first.
  Without complete engagement details the Dossier is useless.
