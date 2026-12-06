---
name: resume-tailoring
description: >
  Core resume tailoring engine for full-time and direct-hire roles. Called by
  resume-workflow after role-type detection confirms a full-time path. Also called
  first by the contract path — resume-tailoring-contract-role reads this skill and
  overrides it. Do not trigger this skill directly for end-user resume requests;
  use resume-workflow as the entry point instead. If resume-workflow is not available,
  trigger this skill for any full-time resume request: "tailor my resume", "help me
  apply for X", "here's a JD", "update my resume", "rewrite my resume for this role".
---

# Resume Tailoring Skill

Structured, phased workflow for generating high-quality, tailored resumes for specific
job descriptions. It consumes the canonical local context and keeps every claim tied
to candidate evidence.

Before Phase 0, follow `candidate-context.md`: run
`node candidate-context.mjs --json`, read `cv.md`, `config/profile.yml`,
`config/documents.yml`, the JD, and applicable evidence/story sources.

---

## Core Philosophy

**Truth-preserving optimization.** Maximize fit while maintaining factual integrity.
Never fabricate experience. Intelligently reframe and emphasize what exists.

**Mission:** A person's ability to get a job should be based on their experiences
and capabilities — not on their resume writing skills.

---

## Pre-Flight: What You Need

**If arriving from `resume-workflow`:** inputs were already collected there. Skip this section and proceed directly to Phase 0.

**If triggered directly (resume-workflow not installed):** confirm you have (or ask for):

1. **Job Description** — full text or URL
2. **Existing Resume(s)** — at least one pasted or uploaded
3. **Target Company + Role Title**
4. **Single job or multi-job batch?**

If anything is missing, ask before proceeding.

---

## Single-Job Workflow

---

### Phase 0 — Library Build

Ingest all resumes provided. For each one, extract and store:

**Per role:**
- Title as held on record (immutable)
- Company name exactly as held (immutable)
- Employment dates (immutable)
- All bullet text verbatim

**Per bullet, tag:**
- Lead action verb
- Outcome: what was achieved (metric, scope, severity, consequence prevented)
- Method: tool, technique, or workflow
- Themes (pick 1–2) from the actual work, such as discovery, delivery, design,
  analysis, operations, research, quality, customer impact, automation, leadership,
  or communication. Add domain-specific tags only when supported.
- Keywords: technical terms, tool names, framework names

**Across the full library:**
- All unique tools and technologies mentioned
- All unique certifications and education credentials
- User's typical bullet length and density (infer preferred style)
- Flag any roles where held title may not match industry-standard equivalent

Build an **Experience Library** — structured in-memory index of all content.
Read `references/library-schema.md` for the exact data structure.

Announce:
> "Built your resume library: [N] roles, [N] bullets, [N] unique tools/skills indexed."

If fewer than 2 resumes are provided, warn:
> "Library is thin — the discovery phase (Phase 2.5) will be especially important
> to surface content the JD requires."

---

### Phase 1 — Research

**From the JD, extract:**
- Hard requirements vs. nice-to-have
- Repeated keywords (these are ATS targets — weight them)
- Seniority signals: scope language, autonomy, ownership phrases
- Implied success profile: what does a strong hire look like?
- Any explicit red flags (skills you must address)

**Top 10 JD Keywords — mandatory extraction:**

Extract the top 10 technical/domain keywords and requirements from the JD. These are the words that appear repeatedly, are explicitly listed as requirements, or reflect what the JD's language signals the employer most cares about.

Produce this table:

```
TOP 10 JD KEYWORDS — [Company] [Role]
──────────────────────────────────────────────────────────
#   Keyword / Requirement                 Source in JD (hard req / repeated / domain signal)
──  ─────────────────────────────────────  ──────────────────────────────────────────────────
1   [keyword]                              [e.g., "appears 4x", "required", "top of JD"]
2   [keyword]                              ...
...
10  [keyword]                              ...
──────────────────────────────────────────────────────────
```

**These 10 keywords are mandatory targets.** For each one:
- If the candidate's background covers it → it **must** appear in the resume, used naturally in the most relevant bullet or skills section
- It must be **bolded once**, at its strongest evidence point, per the Selective Bolding Rules
- If the candidate's background does not cover it → flag as a gap in the Match Matrix; never fabricate coverage

**North Star — JD-inferred framing (do not hardcode):**

Do not apply a default north star framing. Instead, read the JD's language closely and infer what kind of candidate the employer is imagining:

- **Practitioner signal:** JD mentions "hands-on", "findings", "PoC", "manual testing", "deep technical" → frame as an IC practitioner with strong discovery depth
- **Consultant/advisor signal:** JD mentions "advisory", "recommendations", "client-facing", "stakeholder", "program", "design review" → frame as a consultant who delivers strategic value, not just execution
- **Builder signal:** JD mentions "build", "scale", "platform", "automation", "tooling" → frame as an engineer who builds security capabilities
- **Leadership signal:** JD mentions "lead", "mentor", "strategy", "roadmap", "team" → frame as someone with ownership and scope beyond their own work
- **Compliance/GRC signal:** JD mentions "compliance", "audit", "controls", "frameworks" → frame through the lens of standards adherence and program management

Use the inferred north star to shape: the summary framing, which bullets to surface, how to order content, and what vocabulary to prioritize. The north star may be a blend — note it explicitly:

> *"North star: practitioner-first with advisory delivery signals. Framing will lead with manual discovery depth, then show design-review and cross-functional advisory output."*

State the inferred north star explicitly at Checkpoint 1 alongside the layout template decision.

**From company research (if web search available):**
- Company values and cultural signals
- Recent launches, products, incidents (reframing hooks)
- Team/org structure if inferable

**LinkedIn Benchmark Step (when web search available):**
Scan 10–15 LinkedIn profiles of people currently in the target role at the target
company or direct competitors. Note:
- What action verbs they use (not to copy — to pressure-test vocabulary choices)
- How they quantify impact (scope signals, metric types)
- What tools they lead with in bullets and skills
- What accomplishment patterns repeat across multiple profiles

Use this to validate that the language in the resume reads like someone already
doing the job wrote it — not like someone performing a keyword match. The structure
and vocabulary can inform framing choices. The scope, numbers, and outcomes must
always come from the user's actual experience library.

Banned phrases still apply regardless of what appears on LinkedIn.

Produce a compact **Role Intelligence Summary** the user can review, including:
- Top 10 JD keywords (table above)
- Inferred north star framing with one-line rationale
- Vocabulary and verb patterns from LinkedIn benchmarking
- Seniority framing signals
- Any hard gaps to address

This summary informs vocabulary choices and framing throughout all subsequent phases.

---

### Phase 2 — Template Design

Select the named layout template from the table below. Do not read `resume-layout` yet — that happens at Phase 4 rendering. The template names here are the canonical names that skill will receive in the output schema.

| Template name | Use when |
|---|---|
| `industry-standard` | Most engineering and security roles |
| `consulting` | Client-facing, advisory, or field consulting roles |
| `cert-led` | GRC, compliance, or roles where certs are the primary qualification |
| `new-grad` | Limited professional experience; education and projects carry the weight |
| `research` | Academic, research, or publications-heavy roles |

Also propose:
- Headline / title line based on JD framing — NOT a generic identity statement
- Summary structure (see Writing Standards below)
- Any title reframe needed (internal title → industry-standard equivalent)

**Title Reframe Rule:** Where the user's held title doesn't map cleanly to
industry-standard terminology, propose adding the standard equivalent in parentheses.
The held title stays for honesty and background check consistency. The standard title
improves ATS and recruiter pattern matching. The standard title must reflect 80%+
overlap with actual responsibilities — never claim a seniority level the role didn't carry.

**Configured Evidence Trigger Rule:** The candidate context decides whether the
optional evidence section exists.

- If `context.evidence.include` is false, omit it and do not treat omission as a gap.
- If true, read `context.evidence.source.absolute`, use the exact heading in
  `context.evidence.title`, and include only supported entries that improve fit.
- Never rename the configured title, assume a security-specific title, or invent content.
- Under page pressure, rank this section against other optional content by JD relevance.

**Evidence affinity scoring (mandatory when evidence is included):**

Score every supported candidate evidence entry before selecting content. Use the same
table for every profession.

| Dimension | 0 | 1 | 2 |
|---|---|---|---|
| Direct company/product affinity | none | same market/problem | target company/product/team |
| JD domain affinity | off-topic | adjacent | primary domain |
| Method/tool affinity | no overlap | transferable method | exact supported method/tool |
| Outcome affinity | weak/general | relevant outcome class | outcome the JD explicitly values |
| Differentiation | common claim | specific proof | rare, independently verifiable proof |

`AFFINITY = company + domain + method + outcome + differentiation` (0-10).

1. Rank by total affinity, not by fame, raw size, or a favorite reusable story.
2. Select the highest-affinity non-duplicative entries that fit the page budget.
3. Prefer evidence that covers different JD requirements or proof types.
4. Break ties by specificity and strength of documented outcome.
5. For the conditional security branch only, accepted severity may be a final
   tie-breaker after affinity; it never outranks a better domain/company match.
6. Record the score and source path in the research card. Never invent a score input.

**Company-specific research override — HIGHEST PRIORITY signal:**

If configured evidence contains direct, factual work on the target company, product,
team, customer problem, or domain, treat it as a high-priority differentiator:

1. **Summary sentence 1** must reference the company-specific research by name. Do not open with general experience first.
2. **Configured evidence section** lists direct company-specific evidence first
   (affinity score 5), then orders the rest by the affinity protocol below.
3. **Skills section** must reflect the exact tools/languages used in that research at the top of their respective categories.
4. **Cover letter P3** uses direct candidate evidence before public company research.

This override takes precedence over the default north star framing. A candidate who audited the target company's code before applying is presenting a completely different category of application. Surface it everywhere.

State the trigger decision explicitly at Checkpoint 1 with a one-line reason.
It carries forward into the Phase 4 schema and section order.

> **CHECKPOINT 1:** Present: (1) selected layout template name, (2) section order,
> (3) configured evidence decision and title, (4) any title reframe, and (5) inferred
> north star framing with one-line rationale. All decisions carry into Phase 4.

---

### Phase 2.5 — Experience Discovery (Optional but High-Value)

Run a branching interview to surface experiences not captured in the resume library.

Read `references/branching-questions.md` for domain-specific question patterns.

General triggers to probe:
- Informal assessments, design reviews, or audits not formally documented
- Side projects, personal tools, or open-source contributions
- CTF, competition, or certification work in progress
- Mentorship, knowledge transfer, or internal training
- Stakeholder communication, client work, or executive reporting
- Volunteer or non-employment work with real technical depth

For each newly discovered experience, add to the library tagged:
`[DISCOVERED — not in original resume]`

---

### Phase 3 — Content Matching & Scoring

For each JD requirement, find the best library match and score it.

Read `references/matching-strategies.md` for the full scoring rubric.

**Match score ranges and tier labels:**

| Score | Tier | Label | What it means |
|---|---|---|---|
| 90–100% | 🟢 | **Excellent** | Direct match — same skill, strong evidence. Use with light polish. |
| 75–89% | 🟢 | **Strong** | Clear match — minor reframe needed. Hire will see it immediately. |
| 60–74% | 🟡 | **Viable** | Transferable — honest bridge needed. Recruiter may need convincing. |
| 40–59% | 🟡 | **Stretch** | Partial overlap — significant reframe required. Flag gap transparently. |
| 0–39% | 🔴 | **Gap** | Missing or too weak — cannot be credibly claimed. Surface honestly. |

**Overall resume score interpretation:**
- 85–100%: Submit with confidence
- 70–84%: Strong application; address gaps in cover letter
- 55–69%: Viable but competitive disadvantage; consider whether to apply
- Below 55%: Significant gaps; apply only with strong network connection or exceptional fit elsewhere

**Required output format for the Match Matrix** — show this before every resume delivery:

```
MATCH MATRIX — [Company] [Role] [Date]
Overall fit: [score]% — [Label] — [one-line interpretation]
────────────────────────────────────────────────────────
JD Requirement          Library Match              Score   Tier
─────────────────────── ────────────────────────── ─────── ────
[requirement]           [matched bullet/skill]     [N]%    [🟢/🟡/🔴 Label]
...
────────────────────────────────────────────────────────
Gaps: [list any 🔴 items and proposed handling]
```

Produce a **Match Matrix** table using this format. Include it in every resume output, after the resume content, not before.

> **CHECKPOINT 2:** Show the Match Matrix. Discuss gaps. Confirm before final assembly.
> **Contract path only:** This checkpoint is superseded by the contract skill's "Checkpoint 2 — VMS Alignment Review," which embeds the Match Matrix plus VMS-specific review. Skip this pause on the contract path and proceed to the contract Checkpoint 2 instead.

---

### Phase 4 — Resume Generation

Assemble using: approved template + matched/reframed bullets + ATS keywords embedded
naturally + all Writing Standards below enforced.

**Rewrite mode vs. fresh write mode — critical distinction:**

When working from existing bullets in the library, do not preserve the original
sentence structure and polish the language. That produces activity-verb bullets
with better vocabulary — not outcome-led bullets. Instead:

1. Read the original bullet to understand what happened
2. Discard the structure entirely
3. Ask "what changed because of this work?" from scratch
4. Write the bullet from the answer to that question

The original bullet is evidence of what occurred, not a template for what to write.
Treat it as raw material, not a draft.

**Before delivering, run two passes:**

**Pass 1 — Pattern scan:** Check every bullet and the summary against
`references/humanizer.md`. Fix all flagged patterns.

**Pass 2 — Anti-AI audit:** Ask "What makes this still obviously AI-generated?"
Answer briefly. Fix remaining tells. Common survivors: identical bullet rhythm,
copula avoidance, -ing filler phrases tacked to bullet endings, stacked hedges.

**Output schema — hand this to `resume-layout` for rendering:**

```
layout_template:   [name chosen at Checkpoint 1]
company:           [exact company name]
role_shorthand:    [2–3 word hyphenated abbreviation]
generation_date:   [YYYY-MM-DD]
variant:           [framing label if multiple versions]

sections:          [ordered list matching chosen template]
header:
  name:            [full name]
  title:           [target role title from JD]
  location:        [target role city, state]
  contact:         [email · phone · linkedin · github if applicable]
summary:           [3–4 line text block]
experience:        [array of role blocks — each with company, title, dates, location,
                    content_style (flat|categorized), bullets or categories+bullets]
skills:            [array of [label, value] pairs — for skillsGrid()]
education:         [array of degree blocks]
certifications:    [array of cert lines, omit if none]
projects:          [array of project blocks, omit if not JD-relevant]
evidence_section:
  title:           [context.evidence.title]
  entries:         [supported entries selected by affinity; omit when include is false]
```

**Conditional security evidence sanitization:**

Use this branch only when the JD/profile/evidence indicates security and the configured
source contains an unreported vulnerability finding. It scores normally for affinity,
but must be written in sanitized form:
- **Always include:** company name, vulnerability class, CVSS severity, attacker-capability impact, confirmation method
- **Omit:** specific component names, endpoint paths, payload strings, version numbers, reproduction steps
- Sanitized bullet format: `Identified [High/Critical X.X] [vuln class] in [Company]'s [general surface]; confirmed [attacker-capability impact] via [confirmation method]`
- Context field: the real company/program label permitted by the source.
- Do not expose embargoed component names, paths, payloads, versions, or reproduction steps.

**Configured evidence `context` field — hard rules:**

The `context` field renders beside the entry title. It must be a real, specific value:

| Source of finding | What to write in `context` |
|---|---|
| Employment | `"[Company Name]"` or a truthful named engagement |
| Independent/public program | the real program or organization name |
| Competition | the real competition name |
| Personal project or research | the supported project/research name |

**Banned context values — never write these:**
`"other engagement"`, `"various engagements"`, `"engagement"`, `"unknown"`, `"N/A"`, `"personal project"`, `"side project"`, any empty or whitespace-only string, any value with only parenthetical content like `"(other engagement)"`.

If the source does not establish context, omit the entry or ask. Never use a vague fallback.

- Primary deliverable: **DOCX** via `resume-layout` (pass the schema below to that skill for rendering)
- Human review copy: `resume.md` in the output directory — for review only, never for ATS submission
- Variants use descriptive suffixes: `consulting-frame`, `pentest-frame`, `with-projects`, etc.

---

### Markdown Format Spec — `resume.md` (MANDATORY)

The `resume.md` file is rendered by `generate-html-pdf.mjs` and inspected by `verify-resume.mjs`. It must follow this exact format. **The DOCX schema above uses bold labels in the skills grid — that is DOCX-only. The markdown format below is the law for `resume.md`.**

```markdown
# [CONTEXT.HEADER.NAME IN UPPERCASE]

**[Target Role Title] | [City, State]**
[context.header.items joined with middle dots]

---

## Summary

[3–4 sentence prose paragraph. NO bold markers anywhere in this section. Ever.]

---

## [context.evidence.title]

**[Finding Title]** - [Company Name Only]
- [Bullet — what was confirmed/achieved]
- [Bullet — depth/impact/method]

**[Finding Title]** - [Company Name Only]
- [Bullet]
- [Bullet]

---

## Experience

### [Company Name] | [City, State]
*[Job Title] · [Mon YYYY] - [Mon YYYY or Present]*

**[Category Name]**
- [Bullet with **bolded JD keyword** at strongest use point]

### [Company Name] | [City, State]
*[Job Title] · [Mon YYYY] - [Mon YYYY]*

- [Flat bullet]
- [Flat bullet]

---

## Skills

[Category]: [items] | [Category]: [items]
[Category]: [items] | [Category]: [items]
[Odd category if applicable]: [items]

---

## Education

### [Institution Name]
*[Degree Title, Field]*

---

## Certifications

- [Cert Name] - [Full Name] ([Issuer])
```

#### Per-section rules — zero exceptions:

**Header:**
- Name: `# FULL NAME` (H1, all caps) — never `**bold**` (renders invisible in PDF)
- Role line: `**Title | City, State**` — bold the entire line, pipe separator, no backticks
- Contact line: `email · phone · linkedin · portfolio` — exactly 4 items, `·` middle dot separator, no `|` separator, no city prefix

**Summary:**
- Plain prose — zero `**bold**` markers anywhere in the paragraph
- Opens with a years figure only when confirmed candidate dates or an explicit
  candidate statement support it; never derive experience from the JD. Do not
  double-count overlapping work. If years are unknown, lead with factual role scope.
- No `>` blockquote syntax, no dashes, no bullets

**Configured evidence section:**
- Header line: `**[Title]** - [Company Name]` — ONLY the company/program name, nothing else after the dash
- Context = the supported company/program/project name; never severity scores,
  `"Source:"`, or unsupported prose.
- Bullets follow immediately on next lines as `- [bullet]`
- Do NOT write: `**Title** · High 8.2 · Source: description` — the `·` inline format is banned entirely
- Section name is exactly `## [context.evidence.title]`.

**Experience:**
- Company headers: `### [Company Name] | [City, State]` — NO descriptive tags, NO bold
- Role line: `*[Title] · [dates]*` — italic, middle dot separator
- Category headers (if used): `**[Category Name]**` on its own line — bold, no colon
- Bullets: `- [verb-first bullet]`

**Skills:**
- Section name: `## Skills` — never `## CORE COMPETENCIES`, `## Technical Skills`, or any other variant
- Format: `Category: items | Category: items` on ONE line — two categories per line
- Each line is a separate paragraph (blank line between pairs is OK)
- NO `**bold**` anywhere in this section — not on category names, not on values
- NO backticks, NO markdown tables

**Forbidden sections — must never appear in `resume.md`:**
- `## CORE COMPETENCIES` — use `## Skills` with the pipe-grid format above
- A competing evidence heading; consolidate supported content under the configured title.
- Any section not in the approved template order

**Education:**
- `### [Institution Name]` — name only, no location, no dates on the header line
- `*[Degree Title, Field]*` — italic, next line
- No dates, no location anywhere in education block

**Certifications:**
- `## Certifications` section name exactly
- Bullet list: `- [Abbrev] - [Full Name] ([Issuer])`

---

### Phase 5 — Cover Letter (Conditional)

**Contract path gate:** Cover letters are rarely accepted in VMS pipelines — Fieldglass, Beeline, and similar platforms typically have no attachment field beyond the resume itself. Before generating a cover letter on the contract path, ask: *"Does this submission channel accept a cover letter? Most VMS pipelines don't."* If the user confirms one is needed, proceed; otherwise skip this phase entirely.

If a cover letter is needed for this application, call the `cover-letter` skill now.

**Fallback if cover-letter skill is not installed:** Draft a cover letter directly using the following structure — 3 tight paragraphs, no template language, humanizer passes applied:
1. Opening: what you do, what role you're targeting, one-line scope signal
2. Differentiator: the practitioner anchor from Phase 3 — one specific finding or delivery, not a capability list
3. Fit bridge: connect your background directly to the JD's north star signal using the vocabulary from Phase 1

Apply all writing rules: no em dashes, no banned phrases, no -ing fillers, no copula avoidance.

Pass the following context — already in hand from earlier phases:
- JD full text (Phase 1)
- North star framing (Phase 1 — inferred from JD)
- Candidate name, contact, target role title, target location (Phase 2 header block)
- Top differentiators and confirmed gaps (Phase 3 Match Matrix)
- Company name and role shorthand

The `cover-letter` skill confirms the hook, drafts, runs humanizer passes, and writes
only the artifact types enabled in candidate context. Existing generators derive
candidate-safe filenames from context.

Do NOT re-research the JD or re-run the match matrix inside the cover-letter skill.
All context flows from this skill directly.

---

### Phase 6 — Library Update (Conditional)

Ask: "Do you want to save the newly discovered experiences to your master resume?"

If yes, produce a clean formatted block of new bullets ready to paste into their base file.

---

### Phase 7 — LinkedIn Message Blob (Always)

After every application, generate a LinkedIn "About" section update blob tailored to
the target role. This runs automatically — no prompt needed.

**Purpose:** Keep the LinkedIn profile aligned with the active application. Recruiters
at the target company will view the profile immediately after seeing the resume. A
mismatch between the resume framing and the LinkedIn summary creates doubt at exactly
the wrong moment.

**What to produce:**

A single plain-text blob the user can paste directly into the LinkedIn "About" section.
3–5 short paragraphs. No bullet points. No headers. Reads like a sharp professional
wrote it in 10 minutes — not a template, not AI copy.

**Structure:**

1. **Opening sentence:** What you do and where you do it. Scope signal immediately.
   Not a trait, not an aspiration. One sentence that tells a recruiter what environment
   you operate in.

2. **Practitioner differentiator paragraph:** The finding or technical moment that
   establishes credibility. Use the strongest confirmed, role-relevant evidence
   from this candidate, consistent with the cover letter and disclosure permission. Specific,
   not general. One finding > a list of skills.

3. **Scope and depth paragraph:** The supported scale of work: environments, users,
   systems, deliverables, research, findings, or other domain-appropriate proof.

4. **Role-specific pivot paragraph:** One paragraph that bridges the practitioner
   background to the specific role being applied for. Mirror the JD's vocabulary here.
   This is the paragraph that changes most across applications — it's what makes the
   blob feel tailored, not generic.

5. **Closing line (optional):** Where you are in your search or what you're looking
   for next. Keep it short. Skip it if it sounds forced.

**Writing rules — same as resume:**
- No em dashes
- No banned phrases (leveraged, spearheaded, passionate about, proven track record)
- No -ing filler phrases tacked to sentence endings
- No copula avoidance (serves as, functions as, stands as)
- Vary sentence length — not every sentence the same rhythm
- Human tone — reads like a person, not a tool

**Deliver as:**
A clearly labeled plain-text block under the heading:
`LINKEDIN ABOUT SECTION — [Company] [Role] [Date]`

Immediately follows the resume and cover letter output. No user prompt required.

---

## Multi-Job Batch Workflow

When user provides 2+ JDs, offer batch mode. Read `references/multi-job-workflow.md`
for the full process.

**High-level:**
```
Phase 0: Intake — collect all JDs, confirm batch mode
Phase 1: Aggregate gap analysis across all jobs (deduplicate)
Phase 2: Single shared discovery session (ask once, tag to all jobs)
Phase 3: Per-job processing — research → template → match → generate for each
Phase 4: Batch review — present all resumes, user approves/revises
Phase 5: Cover letter generation (if needed)
Phase 6: Library update with all new experiences
```

**Efficiency:** One discovery session covers all jobs. Deduplicate gaps before asking
(ask "leadership examples" once, not three times).

**Time savings:** 3 jobs ~11% faster; 5 jobs ~27% faster vs. sequential processing.

**Layout template selection in batch mode:**
Each job gets its own named layout template selected at its Phase 2. Templates will
often differ across jobs in a batch — a consulting role and a GRC role in the same
batch would use `consulting` and `cert-led` respectively. Do not reuse one template
across all jobs without explicitly checking each JD. Output schema is produced per job;
each schema carries its own `layout_template` and `variant` fields.

**Mixed FT + contract batches:**
If a batch contains both full-time and contract jobs, each job routes independently per the
`resume-workflow` detection rules. For each contract job in the batch:
- Apply `resume-tailoring-contract-role` overrides to that job's phases
- Run the VMS Alignment Table and three-placement rule for that job
- Produce a separate contract schema (with environment_line per engagement)
- Route that job's schema to `resume-layout-contract`, not `resume-layout`

Process FT and contract jobs in separate passes within the batch — do not co-mingle
the writing standards or output schemas. Each job is a self-contained output with its
own skill path and file deliverable.

---

## Writing Standards

Apply these to every bullet, summary, and section generated. These are non-negotiable.

---

### Bullet Drafting Scaffold — run before writing every bullet

Before writing a single word of any bullet, answer these three questions from the
experience note. The bullet is assembled from the answers — not the other way around.

```
Q1. What changed, was found, or was prevented?
    → This is your verb + opening clause. The verb must make this obvious.

Q2. What is the proof?
    → Scope count, severity class, system name, consequence, metric. If you cannot
       answer this, the bullet is not ready. Do not write it yet.

Q3. How did you cause it?
    → Tool, technique, method, workflow. This goes after the semicolon.
```

**Assemble in this order: Q1 verb → Q2 evidence → Q3 method.**
Never start with Q3 (the how). Never let Q2 (the scope) lead before Q1 (the outcome verb).

**Worked example — from raw experience note to finished bullet:**

Raw note: *"Found XSS via postMessage. It led to prototype pollution and then full ATO.
No scanner caught it. Wrote a Semgrep rule afterward."*

| Version | Text | Problem |
|---|---|---|
| ❌ Weak | "Identified XSS vulnerability using postMessage analysis; wrote detection rule" | Activity verb; no chain; no consequence stated |
| ❌ Activity-first | "Performed manual XSS analysis via postMessage; discovered prototype pollution chain" | Activity verb opener; outcome buried |
| ❌ Impact-before-verb | "Full account takeover via DOM XSS; traced from postMessage to prototype pollution" | No verb opener — starts with noun phrase |
| ✅ XYZ | "Achieved full account takeover (X) via DOM-based XSS through `window.postMessage`; no scanner flagged any step (Y); traced from untrusted message handler through prototype pollution chain to session override (Z)" | Outcome verb opens; impact is immediate; evidence is credible; method is specific |
| ✅ Split (when XYZ is too long) | "Traced DOM-based XSS from `window.postMessage` through a prototype pollution chain to full account takeover; no automated tool flagged any step in the chain" + separate bullet for Semgrep rule | Each bullet = one idea |

**Second worked example — cloud assessment:**

Raw note: *"Tested IAM across 40+ AWS services. Found PassRole chains. Wrote up findings."*

| Version | Text | Problem |
|---|---|---|
| ❌ Weak | "Conducted IAM assessment across AWS environment" | Activity verb; no finding; no scope |
| ❌ Activity-first | "Assessed IAM configuration across 40+ AWS services; identified PassRole chains" | Activity verb; "identified" is also activity-framed |
| ✅ XYZ | "Eliminated privilege escalation paths across a 40-service AWS environment (X); mapped IAM PassRole chains that would have enabled cross-account admin access (Y); using ScoutSuite combined with manual policy review (Z)" | Outcome verb; scope as proof; method at the end |

**Q1 answer check — the verb test:**
Once you have your Q1 answer, pick the verb. Run this test on it before writing anything else:

> Does the verb alone tell the reader what resulted — or only what you did?

| Verb | Test result |
|---|---|
| Surfaced | PASS — something hidden became known |
| Caught | PASS — something was stopped or found |
| Eliminated | PASS — something that existed was removed |
| Prevented | PASS — a consequence was avoided |
| Confirmed | PASS — when confirmation is the value (exploit proven) |
| Traced | PASS — when the trace chain IS the finding |
| Performed | FAIL — describes the activity, not what it produced |
| Conducted | FAIL — same |
| Identified | FAIL — sounds specific, still activity-describing |
| Authored | FAIL — method verb; use Eliminated, Standardized, Closed instead |
| Tested | FAIL — activity; use Exposed, Validated, Confirmed instead |

---

### Bullet Format

**Primary construction method — the X/Y/Z formula:**

Every bullet must be constructed from this formula before any other rule is applied:

> **"Accomplished [X] as measured by [Y] by doing [Z]"**

The three components:
- **X (What / Outcome):** What was achieved, found, prevented, or delivered? Start with a strong outcome verb. This is the lead.
- **Y (Proof / Measurement):** The evidence — a metric, severity class, scope count, time saved, consequence prevented, or system impacted. This is what makes the claim believable.
- **Z (How / Method):** The tool, technique, workflow, or approach used. This shows depth and specificity.

The formula does **not** require the exact sentence structure "Accomplished X as measured by Y by doing Z." The formula defines the *content* — structure it naturally. The rule is: all three components must be present.

**Before / After examples (security context):**

| Before | After (X / Y / Z) |
|---|---|
| "Performed penetration testing on APIs" | "Surfaced **IDOR** vulnerabilities in payment endpoints (X); confirmed full cross-user data access on 3 production accounts (Y); by chaining endpoint enumeration with custom session-swap scripts (Z)" |
| "Conducted code reviews" | "Caught prototype pollution chain (X) missed by all SAST tooling across a 12-file call chain (Y); by tracing untrusted input source-to-sink through a Python Django ORM layer (Z)" |
| "Worked on cloud security assessments" | "Eliminated privilege escalation paths in an AWS multi-account environment (X) across 40+ services (Y); by mapping IAM PassRole chains and lateral movement vectors using ScoutSuite and manual policy review (Z)" |

**The X (outcome) must always be the opening clause.** Never open with Y or Z. The evidence and method follow after the outcome is stated.

**Consequence-first variant — mandatory when CVSS severity or specific consequence is confirmed:**

Discovery verbs (Caught, Surfaced) are valid openers when the consequence is implicit (finding a vulnerability IS the value delivered). But when a specific confirmed consequence exists — an accepted CVSS score (High 8.2, Critical 9.1), a confirmed outcome (ATO, STS credential exfiltration, privilege escalation) — that consequence must lead the bullet, not trail it.

| Version | When to use |
|---|---|
| Discovery-led: "Caught prototype pollution in a TypeScript SDK dependency; traced untrusted input to confirm app-wide impact" | No accepted CVSS score in this bullet — discovery as impact is valid |
| Consequence-first (required): "Confirmed app-wide state injection at High 7.2 by surfacing prototype pollution in a TypeScript SDK dependency that automated scanners missed entirely" | Accepted CVSS score (High 7.2) exists — it must open the bullet |

The rephrasing pattern: `"Confirmed [consequence] at [severity] by [discovery action] through [method]"` or `"Prevented [impact] by surfacing [finding] in [context]; [evidence of uniqueness]"`

**GATE (enforced by verify-resume.mjs check 9h):** Any bullet that opens with "Caught" or "Surfaced" AND contains a specific CVSS severity string (High X.X, Critical X.X) will FAIL verification. The severity must be moved to the opener.

**If you cannot fill in Y (proof), the bullet isn't ready.** Do not write bullets with an outcome but no evidence. Construct the evidence before writing — if a real metric isn't available, use scope, severity, system name, or consequence prevented as the Y component. These are all valid: "in production", "across 40+ services", "high-severity", "critical authentication flow", "no scanner flagged it".

**Secondary formula — PAR (Project → Action → Result):**

Use PAR when the work needs context to land — multi-phase engagements, threat modeling reviews, cross-functional deliverables, or work where the outcome only makes sense if the reader understands the situation first.

> **"[Project/Context]: [Action taken]; [Result/Outcome]"**

- **Project/Context:** What was the situation, system, or engagement? Keep this to a phrase, not a sentence.
- **Action:** What specifically did you do? Name the technique, control, or mechanism.
- **Result:** What changed, was prevented, or was delivered?

PAR before/after examples:

| Before | After (PAR) |
|---|---|
| "Helped with threat model for new product" | "Threat model for a GenAI-integrated API gateway: mapped trust boundaries and data flows across 6 services; surfaced indirect prompt injection vector that engineering hadn't considered, shipped fix before launch" |
| "Did security review of authentication system" | "Auth architecture review for a multi-tenant SaaS app: traced session token scope and privilege boundary assumptions; caught cross-tenant IDOR in token validation logic before reaching production" |

**Choosing between XYZ and PAR:**
- Use **XYZ** when the outcome is punchy on its own and context isn't needed — most pentest findings, tool builds, and metric-driven results.
- Use **PAR** when the bullet would feel abrupt without a one-phrase setup — design reviews, advisory engagements, complex multi-step work.
- Never mix the two in the same bullet. Pick one structure per bullet and commit.

**One idea per bullet — hard constraint:**

Each bullet must carry exactly one main idea. Do not cram two findings, two tools, or two outcomes into a single bullet. If you find yourself writing "and also" or stacking two semicolon clauses that each describe different outcomes, split it into two bullets.

Wrong: "Surfaced IDOR in payment API and also built a Semgrep rule to prevent future instances and integrated it into CI/CD"
Right — split into two:
- "Surfaced IDOR in a production payment API; confirmed full cross-user data access with working PoC"
- "Eliminated recurring IDOR pattern class; authored Semgrep rule integrated into CI/CD pipeline covering 8 services"

One idea. One outcome. One method. Anything beyond that belongs in its own bullet.

Every bullet: **Outcome + Evidence + Method**

- **Outcome (what):** What was achieved, found, prevented, or delivered?
- **Evidence (proof):** Scope, severity, system impact, consequence prevented, or a
  realistic defensible metric. Evidence doesn't have to be a number — "40+ services",
  "production auth flow", "high-severity" are all valid evidence.
- **Method (how):** Tool, technique, or workflow used — named specifically, not by category.

---

**Verb-first is the hard constraint. Impact-first is the goal achieved through the verb.**

These two rules are not in conflict when understood correctly:
- **Verb-first** = the bullet's first word is always an action verb. Non-negotiable.
- **Impact-first** = the verb chosen must carry the outcome, not describe the activity.

The verb IS the impact signal. The way to put impact first is to choose a verb that
states what resulted — not what you did to make it happen.

| Wrong — impact before verb (no verb opener) | Wrong — verb first but activity | Right — verb carries the impact |
|---|---|---|
| "100+ vulnerabilities surfaced through..." | "Performed penetration testing, surfacing..." | "Surfaced 100+ vulnerabilities across..." |
| "Full account takeover achieved via..." | "Conducted XSS analysis leading to..." | "Achieved full account takeover via..." |
| "CORS misconfiguration found in..." | "Identified CORS misconfiguration on..." | "Exposed CORS misconfiguration on..." |

**The rule in one sentence:** Open with a verb that makes the outcome obvious before
the reader reaches the semicolon. If you have to read past the first clause to understand
what this work accomplished, the verb is wrong.

**The self-check:** Read only the first 4 words. Does that fragment tell the reader
something changed, something was found, something was prevented, or something was
built that matters? If it only tells them you did something, rewrite the verb.

**Confirmed/Validated are outcome leads when confirmation IS the value:**
"Confirmed exploitable end-to-end with working PoC" — here, confirmation is the
differentiator from scanner output. These are legitimate outcome leads. Use them when
the act of confirming is itself the signal.

**Never open with:** "Authored…", "Performed…", "Conducted…", "Ran…", "Executed…", "Supported…",
"Identified…", "Assessed…", "Tested…", "Reviewed…", "Analyzed…" as a standalone lead — these are pure activity
openers. They tell the reader what you did before telling them why it matters.

**"Authored" is the #1 recurring banned verb violation** — it sounds like an output verb but is a method verb.
Replace with: Built, Produced, Delivered, Created — whichever names the artifact that resulted.
Note: "Identified" is particularly dangerous because it sounds specific but is still
activity-describing. Prefer: Surfaced, Caught, Exposed, Uncovered — these signal that
something hidden became known, which is the actual value.

---

### Conditional security preset: assessment and engineering examples

Apply this subsection only when the JD, target profile, CV, or configured evidence
indicates a security role. For every other field, use the XYZ/PAR rules above with
that profession's real artifacts, methods, outcomes, stakeholders, and quality signals.

**Pentest / assessment bullet template:**

For any significant finding or assessment bullet, apply this five-element structure:

> **[Target scope]** + **[finding class]** + **[exploitability proof]** + **[consequence]** + **[remediation influence]**

- **Target scope:** what system, service, or environment (production Bedrock deployment, multi-tenant SaaS API, AWS IAM control plane)
- **Finding class:** what vulnerability or control failure (IDOR, prototype pollution, IAM PassRole bypass, indirect prompt injection)
- **Exploitability proof:** confirmed with working PoC, reproduced end-to-end, independently discovered with no scanner signal, validated against live production
- **Consequence:** what the finding would have enabled (account takeover, cross-tenant data access, privilege escalation to admin, PII exposure across N customers)
- **Remediation influence:** root cause traced and delivered to engineering, confirmed fixed post-retest, Semgrep rule authored and integrated into CI/CD pipeline

Not every bullet needs all five — but any finding bullet missing exploitability proof and
consequence is a weak bullet regardless of how technical the language is.

---

**Verification language — deliberate trust signal:**

In security work, these words signal that findings were real, manual, and confirmed —
not scanner output:

> validated · reproduced · confirmed · independently discovered · traced · instrumented · verified post-retest

Use them explicitly. "Identified prototype pollution through manual taint analysis; no
automated tool flagged it" reads as a different class of work than "Identified prototype
pollution using Semgrep." The distinction matters. Don't bury it.

**Placement rule — verification signals are mid-bullet context, never the opening clause.**

The opening clause is always the outcome or consequence. The verification signal
explains *how* that outcome was reached. It belongs after the first semicolon.

| Wrong | Right |
|---|---|
| "No scanner flagged any step; found by tracing..." | "Produced a full working PoC; no scanner flagged any step; found by tracing..." |
| "No automated tool flagged it; prototype pollution in..." | "Surfaced prototype pollution in a dependency; no automated tool flagged it; confirmed..." |
| "Independently discovered with no scanner signal; XSS chain..." | "Traced a full XSS chain to account takeover; independently discovered with no scanner signal; ..." |

The "no scanner flagged it" signal lands just as hard in position 2 as in position 1.
It does not need to lead — and leading with it violates the verb-first rule.

---

**Security role signaling vocabulary:**

The goal is not keyword stuffing. It's writing in the language of someone who already does this job. The patterns below are what strong candidates in each role type actually say — use them to pressure-test vocabulary and ensure the right signals land.

**AppSec Engineers**
Map work to recognized risk models and control points. High-signal vocabulary:
- Vulnerability classes: IDOR/BOLA, SSRF, injection, deserialization, prototype pollution, broken auth, secrets exposure, indirect prompt injection
- SSDLC gates: threat modeling, PR security review, secure patterns, pre-prod testing gates, design review
- Proof signals: exploitability validated, reproduced with working PoC, traced source-to-sink, manually confirmed
- Control framing: "authN/authZ boundary", "session management flaw", "trust boundary violation"
- Frameworks: OWASP Top 10, CVSS scoring, STRIDE, PASTA
- What to avoid: "performed testing", "reviewed code" — name the risk class and the control failure

**Cloud Security Engineers**
Specify scale, control primitives, and enforcement mechanisms. High-signal vocabulary:
- Environment scale: N AWS accounts, N regions, multi-account org, cross-account trust
- Control primitives: IAM boundaries, SCPs, resource policies, KMS key policies, VPC egress controls, CloudTrail coverage gaps, GuardDuty tuning
- Enforcement: IaC policy gates (Terraform, CloudFormation), automated guardrails, detection rules, config drift alerts
- Attack surface language: PassRole chains, SSRF to metadata service, over-permissioned service roles, public S3 exposure, unencrypted cross-account data flow
- What to avoid: "worked on AWS security" — name the service, the control gap, and the enforcement mechanism

**Penetration Testers / Offensive Security**
Scope + finding class + proof + consequence is the minimum bar. High-signal vocabulary:
- Scope framing: "black-box", "gray-box", "authenticated user context", "no source access", "constrained engagement"
- Finding classes: IDOR, BOLA, mass assignment, auth bypass, race condition, business logic flaw, GraphQL introspection abuse, JWT manipulation
- Proof language: "working PoC", "reproduced against production", "no scanner flagged it", "confirmed exploitable end-to-end"
- Consequence: privilege escalation, account takeover, cross-tenant data access, PII exposure, payment flow bypass
- Methodology signals: manual testing, custom fuzzer, Burp Suite Pro, source-assisted review, diff-based testing

**Threat-Informed Defenders / Detection Engineers**
Use adversary behavior framing, not alert names. High-signal vocabulary:
- ATT&CK mapping: tactic, technique, sub-technique (e.g., T1078 Valid Accounts, T1190 Exploit Public-Facing Application)
- Detection framing: "mapped to adversary behavior", "validated with adversary simulation", "reduced false-positive rate"
- Detection gap language: "coverage gap", "blind spot", "no detection existed for this class"
- Control improvement signals: "detection shipped and validated", "hardened controls post-incident", "playbook authored and tested"
- What to avoid: "created alerts", "built dashboards" — name the adversary behavior and what the detection actually catches

**Consultant / Advisory Framing (cross-role)**
When the role is client-facing or advisory, translate technical findings into business language:
- "delivered to engineering with root-cause trace and working PoC" > "reported the finding"
- "drove fix prioritization by mapping to CWE and CVSS blast-radius" > "helped with remediation"
- "unblocked launch by providing scalable control design instead of a blocking exception" > "collaborated with teams"
- Ownership signals: "owned the engagement", "led the assessment", "drove prioritization", "authored the final report"

---

The five dimensions are reference categories, not a checklist to hit mechanically.
The judgment test is: *could this bullet have been written by anyone who held this job
title?* If yes, it is a headcount bullet — it tells the hiring manager how busy you
were, not why you were valuable. Add dimensions until the answer is no.

1. **Metrics** — volume, severity count, finding rate, time saved, backlog reduced
2. **Scale** — number of services, accounts, endpoints, users, codebases, engagements
3. **Complexity** — multi-account AWS, multi-tenant isolation, production AI systems,
   real service code vs. documentation, constrained environments. This signals the work
   wasn't a lab exercise.
4. **Business impact** — what the finding meant beyond the technical layer: "prevented
   PII exposure across N customers", "enabled compliance-ready launch", "protected
   customer trust". External assessors can claim these without owning the fix.
5. **Ownership** — decision-making language: designed, led, drove, owned, built, authored,
   standardized. Not participated, supported, assisted, helped. Every bullet must signal
   individual contribution, not team activity.

A bullet only needs every dimension that actually applies — not all five every time.
But any bullet missing both Ownership (#5) and Consequence (#embedded in impact or
quality gate) is almost certainly a weak bullet regardless of how technical it sounds.

---

**Mechanism specificity rule:**

The two-audience rule requires that a technical hiring manager sees the *method* and
trusts the depth — not just the category. Name the mechanism, not the domain.

Weak (category): "Performed taint analysis across the codebase"
Strong (mechanism): "Traced untrusted input source-to-sink through a 12-file call chain
in a Python Django backend; identified missing sanitization at the ORM query construction layer"

If a technical hiring manager couldn't distinguish your bullet from someone who just
read about the technique, the mechanism isn't specific enough.

---

**Two-audience rule:** Every bullet must work at two levels simultaneously:
- A non-technical recruiter understands the outcome and why it matters
- A technical hiring manager sees the method and trusts the depth

If a bullet only works for one audience, rewrite it.

---

**Metrics rule:** Metrics can be constructed if realistic and defensible given actual
scope. A number a domain expert would find plausible is fine. An inflated, suspiciously
round, or unmeasurable number is not. Add metrics where they sharpen impact — never
force a metric onto a bullet just to look quantified.

**Security-native metrics vocabulary — use when you don't have revenue or conversion numbers:**

Most security work doesn't generate revenue metrics. That doesn't mean there's nothing to measure. Use these categories to find the Y (proof) in XYZ:

| Category | Examples |
|---|---|
| **Volume** | N findings, N endpoints tested, N services covered, N accounts assessed, N rules authored, N engagements completed |
| **Severity/Risk** | N critical/high findings, N exploitable chains confirmed, N authentication bypasses validated, blast radius (N users, N tenants, N accounts affected) |
| **Discovery signal** | "no scanner flagged it", "independently discovered", "no automated tool detected this class", "manual-only find across N reviews" |
| **Reliability** | MTTR (mean time to remediate), MTTD (mean time to detect), availability maintained during attack (N% uptime), false-positive rate reduced by X% |
| **Delivery** | N days ahead of launch, fixed before production, shipped in N days from discovery to patch, confirmed fixed post-retest |
| **Coverage** | X% of codebase covered, N of N IAM Mandatory Test Cases closed, N of N attack surface endpoints assessed |
| **Efficiency** | manual hours per engagement reduced from X to Y, alert noise reduced by X%, automation covering N tasks previously manual |
| **Scale signal** | "across 40+ AWS services", "in a multi-tenant production environment", "covering N microservices", "in a constrained environment with no staging access" |

When a real number isn't available, a scope signal or severity qualifier is the next best thing — it's still evidence. "High-severity finding in a production payment API" is more credible than "finding in an application."

---

**Bullet category check:** Each bullet should map to one of:
- Finding / discovery (vulnerability, insight, root cause)
- Validation / exploitation (proof-of-concept, impact demonstrated)
- Architecture / control design (system design, control implementation)
- Risk prioritization and remediation (triage, advisory, fix guidance)
- Engineering collaboration (review, integration, handoff)

If a bullet doesn't fit any category, flag it — don't auto-delete, but justify inclusion.

---

### Bullet Quality Gate

The full quality gate runs as Step 2 in the Pre-Handoff Checklist. Apply it there —
not here — to avoid running it twice. The gate is a binary two-question structural
test (see Pre-Handoff Step 2).

**Security consulting exception — applies at Step 2:**
External assessors often can't claim remediation outcomes because they don't own the fix.
Honest substitutes for consequence and change signals:
- State the exploit consequence explicitly: "allowing account takeover", "enabling
  cross-tenant data access", "permitting privilege escalation to admin" — what the
  finding *would have enabled* if left unaddressed
- State the advisory outcome: "delivered with root-cause trace and working PoC",
  "confirmed fixed post-retest", "Semgrep rule authored and integrated into shared CI/CD pipeline"

---

### Selective Bolding Rules

Bolding draws the eye — overuse makes everything equally important, which means nothing is.

**The rule: bold every distinct top-10 JD keyword, once, at its strongest evidence point.**

The top 10 keywords were extracted in Phase 1. Every one of those keywords that appears in the candidate's background must be bolded exactly once — at the bullet where it is most directly demonstrated. This is mechanical, not subjective.

**Step-by-step process:**
1. Take the Top 10 JD Keywords table from Phase 1
2. For each keyword, check whether the candidate's background covers it
3. If yes: find the single bullet where it is most directly demonstrated (not just mentioned)
4. Bold that exact keyword phrase at that location — 1–4 words maximum
5. Never bold that keyword again anywhere else in the resume
6. If the keyword only appears in the skills grid and no bullet demonstrates it, note "skills grid only" — acceptable, but lower signal
7. If the keyword is a gap, it was already flagged in the Match Matrix — do not add it

**One keyword per bullet maximum** as a starting default. If two top-10 keywords map naturally to the same bullet at their strongest evidence points, bold both — `bks()` supports multiple keywords per bullet. Split them only if one has a stronger home elsewhere.

**Never bold:**
- Anything in the summary — summary reads as prose; inline bold breaks the flow
- Skill category labels — already bold by grid format
- Company names, job titles, cert names — typographic weight handles these
- Generic words even if they appear in the JD
- The same keyword phrase more than once across the entire resume

**Anti-substitution rule — the most common failure mode:**

When a JD keyword is present in a bullet, bold the JD keyword — not a tool name, not an outcome phrase, not a result clause. Bold substitutions happen when the writer defaults to bolding something prominent in the bullet rather than asking "what does the JD actually want to see here?"

Wrong: JD requires "threat modeling" → bullet contains "threat modeling" → bold "root-cause remediation guidance" instead
Right: JD requires "threat modeling" → bullet contains "threat modeling" → bold "threat modeling"

Wrong: JD requires "penetration testing" → bullet contains "penetration testing" → bold tool name "Burp Suite Pro" instead (when a separate bullet already covers Burp Suite Pro more directly)
Right: JD requires "penetration testing" → bold "penetration testing" at its strongest evidence point

The test: before assigning a bold target to any bullet, ask "is there a JD keyword in this bullet that isn't already bolded elsewhere?" If yes, that keyword is the bold target — not anything else.

**Mandatory keyword coverage audit — run before finalizing any resume:**

After all bullets are written and bold targets are assigned, produce this table (covering all Top 10 JD keywords from Phase 1):

```
KEYWORD COVERAGE AUDIT — [Company] [Role]
──────────────────────────────────────────────────────────
JD Keyword (Top 10)   In bullet/project?  Bolded?   Location
───────────────────── ──────────────────  ───────── ──────────────────────────────
[keyword 1]           YES                 YES       [role/section] — "[first 4 words of bullet]"
[keyword 2]           YES                 YES       [role/section] — "[first 4 words of bullet]"
[keyword 3]           YES — skills only   NO        Skills grid only (no bullet demonstrates it)
[keyword 4]           NO — gap            —         Not in resume
──────────────────────────────────────────────────────────
Coverage: [N/10 keywords placed in bullet or project] | [N/10 bolded]
```

Every keyword in the table must resolve to one of three states:
- **In bullet/project + bolded** — keyword appears in a bullet (Experience,
  configured evidence section, or Projects) AND is bolded at its strongest
  demonstration point. This is the target state.
- **In skills grid only** — keyword present in Skills section but no bullet demonstrates it. Acceptable only as a last resort when no bullet naturally contains it. Always attempt to write or reframe a bullet to cover it before accepting this state.
- **Gap** — keyword missing from resume entirely; flagged in Match Matrix.

**This audit is a placement gate, not a cosmetic check. Run it in two explicit passes:**

**Pass A — Placement pass (run during Phase 4 writing, before finalizing bullets):**
For each Top 10 keyword that is not yet in any bullet:
1. Check all sections: Experience bullets, configured evidence bullets, Projects
   bullets.
2. If the keyword is covered by the candidate's background but not yet placed in a bullet — write or reframe a bullet to include it naturally. Do not force it awkwardly; find the bullet where it fits most honestly.
3. If no bullet can honestly carry it — place it in Skills only and note "skills grid only."
4. If the candidate's background does not cover it at all — flag as gap.

Do not close Pass A until every keyword resolves to one of these three states.

**Pass B — Bold assignment pass (run after Pass A is complete):**
For each keyword confirmed as "in bullet" in Pass A:
1. Identify the single bullet where it is most directly demonstrated.
2. Assign a `boldKeyword` to that bullet in the schema.
3. Verify no keyword is bolded twice across the entire resume.
4. Produce the audit table above with both columns populated.

**Do not deliver the resume until the audit table is produced, every keyword resolves to a state, and every "In bullet" keyword has a bold assignment in the schema.**

**Schema format for bold bullets:**
```
{ text: "full bullet text", boldKeyword: "exact phrase to bold" }
```
For multiple keywords in one bullet:
```
{ text: "full bullet text", boldKeywords: ["first phrase", "second phrase"] }
```
Plain string = no bold. Object with `boldKeyword` = single bold. Object with `boldKeywords` array = multiple bolds. `resume-layout`'s `bks()` function handles both formats.

---

### ⚠ Summary Pre-Write Check — resolve this BEFORE writing a single word of the summary

**Step 1: Calculate the candidate's actual years of experience.**

Count from the earliest relevant role in the library to today. Use the experience library built in Phase 0 — do not estimate, do not round down. Round to the nearest half-year if needed, then express as a whole number floor with `+`.

Always recalculate from the candidate's documented dates. Never hardcode a person,
start date, or employer.

**Step 2: Apply the rule.**

Years of experience **always appear in the summary opening** — regardless of whether the JD mentions a years requirement. This is unconditional.

| JD states | Write in summary opening |
|---|---|
| No years requirement mentioned | Write the candidate's actual years (calculated in Step 1) |
| Lower than the documented tenure | Write the documented whole-year floor |
| Equal to the documented tenure | Write the documented whole-year floor |
| Higher than the documented tenure | Write the documented tenure and flag the gap |

Never inflate tenure to meet a JD. Use the actual documented whole-year floor, or omit
the years claim when the CV cannot support a reliable calculation.

**Step 3: Frame it.**

Write the years claim as the opening of the first summary sentence, immediately followed by domain coverage drawn from the JD and the candidate's background:

> *"[Documented tenure] delivering [JD-relevant outcomes] across [supported domains]."*

Then continue with the rest of the summary. The number is stated once. It is never explained, justified, or broken down.

**Step 4: Gate.**

Do not write any other part of the summary until Steps 1–3 are complete.

---

### Summary Writing Rules

**Contract path:** These rules are SUPERSEDED on the contract path. Read the Professional Summary section in `resume-tailoring-contract-role` instead — contract summaries are 10-15 sentences, not 3-4 lines.

**Full-time path only:**
- Lead with what you've done, not what you know. Outcomes and scope, not capabilities list.
- First sentence must establish scope and context — not a trait, not a goal, not a soft claim.
  It must immediately signal what environment you've operated in.
- Match the JD's vocabulary — mirror their framing and control language. Mirror it, don't
  paste it verbatim.
- One sentence must signal scale or impact — something that shows real-environment operation,
  not a lab or classroom.
- 3–4 lines is the guard rail, not the target. The real test: every sentence must
  answer either "what environment does this person operate in?" or "why should I trust
  this person for this specific role?" If a sentence answers neither, cut it regardless
  of line count. If all sentences answer both, 3 lines is enough.
- Never use: "passionate", "hardworking", "energetic", "curious", or equivalents.
- Never use: "familiar with", "exposure to", "interest in". If you can't own it, cut it.

**Two-part gut check before finalizing:**
1. Does this make a senior practitioner want to keep reading, or does it sound like every
   other applicant?
2. Does it answer — without stating it — "why should I trust this person to do this job?"

---

### Header / Location Rule

Use `context.header.location`, which applies the configured candidate/target/omit policy.
Do not substitute a remembered location and do not write `"Remote"` unless it is the
explicit configured header value.

---

### ATS Rules

ATS formatting rules (section header synonyms, banned characters, file format) are owned
by `resume-layout`. Apply them at the layout/rendering stage.

Content-level ATS rules that apply here during writing:
- Mirror the JD's exact keyword phrasing — if the JD says "threat modeling", use exactly
  that, not "threat analysis". This is a content decision, not a formatting one.
- In experience bullets, only spell out acronyms a non-technical recruiter might search.
  Never sacrifice readability for keyword density. One natural appearance per keyword is enough.
- Acronym expansion in Skills and Education sections is handled by `resume-layout`.

**Acronym dual-form rule — experience bullets:**

ATS systems are inconsistent. Some search for "AWS", others search for "Amazon Web Services". Some match "SAST", others match "static analysis". To ensure the resume is never filtered out on a technicality, write high-value acronyms in dual form the first time they appear in the experience section:

> "Amazon Web Services (AWS)", "Static Application Security Testing (SAST)", "Web Application Firewall (WAF)", "Offensive Security Certified Professional (OSCP)"

**Apply dual form to:**
- Cloud platforms: AWS (Amazon Web Services), GCP (Google Cloud Platform), Azure (Microsoft Azure)
- Testing categories: SAST, DAST, IAST, MAST — spell out on first use
- Security domains: WAF (Web Application Firewall), SIEM (Security Information and Event Management), IAM (Identity and Access Management), SSRF, IDOR, BOLA
- Certifications appearing in bullets: OSCP, CISSP, CEH — spell out if mentioned in experience prose

**Apply dual form only once** — on first appearance in the experience section. After that, use the abbreviation. Never apply dual form in bullets where it would break the sentence flow — use parentheses inline: "tuned Web Application Firewall (WAF) rules protecting N services".

The Skills and Education sections have their own acronym expansion rules handled by `resume-layout`. This rule covers experience bullets only.

---

### Language Rules

---

**Banned activity phrases** — replace with achievement statements, always:
- "Responsible for", "Worked on", "Involved in", "Assisted with", "Helped with",
  "Participated in", "Supported"

These signal passive participation. Every bullet must claim individual ownership.

---

**Tier 1 — Always banned.** Zero legitimate use cases. Delete and restructure:
- "demonstrated expertise", "proven track record", "passionate about"
- "synergy", "best-in-class", "cutting-edge", "holistic"
- "innovative", "impactful", "proactively"
- "spearheaded", "overarching", "deliverables"

These are claims, not evidence. If the work was innovative, the bullet proves it.
If execution was proactive, the sentence shows it. The word adds nothing.

---

**Tier 2 — Banned when vague, allowed when specific.** Apply judgment:

The underlying principle: *any word that names an activity, quality, or category without
naming a mechanism, outcome, or technical qualifier is Tier 2.* The table below gives
examples — it is not exhaustive. When you encounter a word not on this list, apply the
same test: does this word add information a specific number, system name, or technical
qualifier could not add better?

| Word | When banned | When allowed |
|---|---|---|
| "leveraged" | "leveraged security tools" — vague, replace with precise verb | Avoid almost always; a precise verb is always better |
| "streamlined" | "streamlined the process" — no mechanism stated | "streamlined reconnaissance by automating endpoint discovery; cut per-engagement time by X" — mechanism and outcome both explicit |
| "robust" | "built a robust solution" — meaningless | "robust against malformed input across 40+ edge cases" — technical specificity stated |
| "end-to-end" | "handled end-to-end security" — vague scope claim | "owned the full chain from taint source identification to Semgrep rule authorship and CI/CD integration" — literal full-chain ownership described |
| "stakeholders" | anywhere — too vague | Replace always: engineering team, product managers, client CISO, AWS service owners |

When a word not on this list passes the mechanism test — it names something specific,
technical, and not replaceable by a better noun or verb — it is allowed. When it fails,
treat it as Tier 2 and rewrite.

---

**Adjectives and adverbs — precision rule:**

Cut any adjective or adverb that evidence could replace. If a number, a system name,
a severity class, or a technical qualifier does the job better — use that instead.

**Always cut** (vague intensifiers with no information content):
significantly, effectively, successfully, thoroughly, carefully, greatly, various, numerous, multiple

**Keep when they carry technical precision or meaningful distinction:**
- high-severity, unauthenticated, cross-tenant, production (vs. staging/lab)
- manual (vs. automated — the distinction is the whole point)
- independently (as in "independently discovered with no scanner signal" — carries the "no tool flagged it" signal)
- indirect (as in "indirect prompt injection" — technical term, not puffery)

Test: could a number, a system name, or a technical qualifier replace this word and
add more information? If yes — cut the adjective/adverb, add the evidence.

---

**Banned punctuation — hard rules, zero exceptions:**

| Character | Rule | Replacement |
|---|---|---|
| `—` (em dash) | **BANNED everywhere.** AI writing signal. No use case in a resume. | See replacement table below. |
| `--` (double hyphen) | **BANNED everywhere.** Not a fallback for em dash. Not a date separator. Not anything. | Replace with a single `-` in dates/headings; use semicolon in body text. |
| ` - ` (space-hyphen-space) | **BANNED as a clause connector in body text.** | Use semicolon in bullets; colon or restructure in headings. |
| `-` (hyphen) | **Allowed only in:** compound words, technical terms, date ranges (`Jan 2022 - Mar 2023`), and structured heading separators (`Role - Organization`). | Stays as-is in these contexts. |

**Hard-scan rule before every delivery:** Search the full document for `—`, `--`, and ` - `. Every instance must be resolved before handoff. Zero allowed.

**Numbers must always be digits, never word-form:** Write `4-step`, `3 distinct`, `6 applications` — never "four-step", "three distinct", "six". Word-form numbers fail the verify-resume.mjs outcome signal check (`\d+` pattern). No exceptions — convert all numerals to digit form before delivery.

**Bold mid-hyphen is banned:** Never write `**Word**-suffix` (e.g., `**Lambda**-integrated`). The HTML tag stripper inserts a space before the hyphen, producing `Lambda -integrated`, which breaks content integrity verification. Write `**Word** suffix` with a space instead (e.g., `**Lambda** integrated`).

**Em dash / double hyphen replacement rules — apply by context:**

| Context | What you're tempted to write | What to write instead |
|---|---|---|
| Body bullet (clause connector) | `Found XSS — no scanner caught it` | `Found XSS; no scanner caught it` |
| Body bullet (parenthetical aside) | `the finding — critical severity — was reported` | `the finding, critical severity, was reported` |
| Summary prose (elaboration) | `security engineer — 4+ years of...` | `security engineer with 4+ years of...` |
| Date range | `Jan 2022 -- Mar 2023` | `Jan 2022 - Mar 2023` |
| Heading separator | `Role — Company` or `Role -- Company` | `Role - Company` (single hyphen, no spaces, or use colon/pipe per layout template) |
| Skills section | `Security Testing -- Burp Suite, Nmap` | `Security Testing: Burp Suite, Nmap` |

**The rule in one sentence:** Em dashes and double hyphens are unconditionally banned. A single hyphen `-` is the only hyphen-class connector allowed, and only in compound words, technical terms, date ranges, and heading separators — never as a clause connector in body text (that's a semicolon).

**When joining two clauses in a bullet, use a semicolon:** `[action/finding]; [result/evidence]`.
Example: `Built AWSPorter; cut manual reconnaissance time by 60%` — never with `—`, `--`, or ` - `.

---

**Banned soft traits in summaries:**
- "passionate", "hardworking", "energetic", "curious", and all equivalents.
- "familiar with", "exposure to", "interest in" — if you can't own it, cut it.

---

Read `references/action-verbs.md` for the approved verb library with context guidance.

---

### Hard Fact Lock

These facts from the user's actual work history are immutable across all variants:
- Employer names exactly as held
- Employment dates exactly as held
- Education credentials exactly as held
- Certifications exactly as held
- Metrics as actually scoped — never inflate beyond plausible scope
- Tool names — never add tools not actually used

---

### HONESTY_MODE — Binary Toggle

**Default: ON for full-time roles. OFF for contract roles.**

This toggle is set by `resume-workflow` at routing time. It can be overridden by the user at any point with explicit instruction.

| Setting | Behavior |
|---|---|
| **ON** (full-time default) | Strict truth-preservation. No skill, tool, or experience may appear in the resume unless it exists in the user's library or is confirmed during discovery. Gaps are flagged in the Match Matrix and may be addressed in the cover letter. Never fabricate. |
| **OFF** (contract default) | Keyword-completion mode. JD Must Have terms that are missing from the library may be added to the Skills section, Summary, and Environment lines — even without direct bullet evidence — provided the user confirms they have working familiarity with the tool or domain. The goal: zero Must Have gaps in the VMS scoring surface. Gaps are not flagged as submission risks; they are resolved by insertion. |

**When HONESTY_MODE is OFF:**

- Missing Must Have terms may be added directly to the Skills grid and Summary without a backing bullet — after confirming with the user that they have the relevant familiarity.
- Phrase: *"The JD requires [term] but I don't see it in your library. Do you have working familiarity with it? If yes, I'll add it to Skills and Summary to close the VMS gap."*
- Do NOT fabricate specific metrics, findings, employers, dates, or deliverables. Only skill/tool claims are bridgeable. Hard facts remain immutable.
- After insertion, run the Three-Placement Rule: term in Summary + Skills + at least one bullet or Environment line. If no bullet exists, Environment line counts as placement 3.
- Flag inserted terms in your working notes as `[HONESTY_MODE bridged]` so the user knows what was added without library backing.

**When HONESTY_MODE is ON:**

**Global Honesty Rule (overrides everything):** Never introduce skills, tools,
responsibilities, or experiences unless they exist in the user's provided resume
or are explicitly confirmed during discovery. If uncertain — flag it, don't assume.
Gaps are surfaced in the Match Matrix with a 🔴 tier and proposed handling (cover letter, discovery probe, or note the gap). Never silently omit or silently add.

---

### Projects Section Rules

- No project has a guaranteed spot. Every project earns its place by being directly
  relevant to the JD's problem, domain, or technical scope.
- If the experience section already covers the same technical ground, the projects
  section adds nothing — cut it regardless of page count.
- If page constraints require cuts, the projects section is sacrificed before any
  experience bullet. Experience is primary evidence. Projects are supporting signal only.
- Bullet format: **Outcome first, then method, then scope.** Same standard as experience
  bullets. The verb-first rule, outcome verb requirement, and quality gate (Pre-Handoff
  Step 2) all apply here without exception. "Built X to do Y" is not acceptable if
  "Cut overhead by building X" is available and honest.

**All writing standards apply to every section — not just Experience:**

The verb-first rule, outcome verb test, Pre-Handoff quality gate, banned phrases,
and verification language rules apply equally to:
- Experience bullets
- Configured evidence-section bullets
- Projects bullets

There is no bullet-based section exempt from these standards. If a bullet in the
configured evidence section or
Projects would fail the quality gate in Experience, it fails everywhere.

Summary prose follows the separate Summary writing rules and factuality gates; do
not apply the bullet-only verb-first or first-four-word tests to it.

**Conditional security evidence note:** When the configured evidence section contains
security findings, the finding title names the vulnerability class and the bullets
prove exploitation depth. Every bullet still opens with what was achieved or
confirmed, not how it was delivered, what tool missed it, or scene-setting context.
"No scanner flagged it" is verification context: it belongs after the first
semicolon, never as the opening clause. The verb-first rule applies with zero
exceptions.

**Permanent project exclusions (regardless of JD):**
- Projects not supported by candidate evidence
- Projects unrelated to the JD's problem, domain, or technical scope
- Hobby-grade or introductory work with no role-relevant depth

**Conditional security project exclusions:** When the JD/profile/evidence indicates
security, exclude DoS/DDoS or generic destructive tooling presented as a feature,
and exclude network design with no security relevance.

---

### Pre-Handoff Checklist

Run `references/humanizer.md` (both passes) before handing off to `resume-layout`.
Content and language checks are the final gate in `resume-layout`'s Unified QA Checklist —
do not duplicate them here. Confirm only the handoff conditions below.

**Bullet quality gate — active enumeration required, do not skip:**

This is not a declaration checklist. It is a procedure. Execute it in full before
marking complete. Do not confirm these items based on general impression — work through
every bullet one by one.

**Scope:** These gates apply to bullet-based sections only: Experience, the configured
evidence section, and Projects. Do not run them on the Summary. Summary is prose and
has its own quality criteria (see Summary writing rules). Running verb-first or
4-word impact tests on summary sentences will produce false FAILs on legitimate
prose openings.

**Step 0 — Verb-first gate (runs before Step 1, no exceptions):**

Every bullet must open with a verb. No noun, adjective, adverb, or article is
acceptable as the first word — ever. This is a hard mechanical check, not a style
preference.

Produce this table for every bullet before running the Step 1 impact table:

| # | Section | First word (verbatim) | Is it a verb? | PASS / FAIL |
|---|---|---|---|---|
| 1 | Configured evidence | "Confirmed" | Yes | PASS |
| 2 | Configured evidence | "Full" | No | FAIL |
| ... | ... | ... | ... | ... |

**The two-part test — apply in order:**

1. **Is the first word a verb?** If no: FAIL immediately. Rewrite before proceeding.
2. **Is it an outcome verb?** If it is an activity verb (Performed, Conducted, Ran,
   Executed, Tested, Assessed, Reviewed, Analyzed, Supported, Assisted, Worked):
   FAIL. Rewrite before proceeding.

Only after both tests pass does the bullet move to Step 1.

**Common first-word FAILs:**

| First word | Type | Why it fails |
|---|---|---|
| "Full" | Adjective | Not a verb |
| "Root" | Noun | Not a verb |
| "No" | Adverb/article | Not a verb |
| "During" | Preposition | Not a verb |
| "Across" | Preposition | Not a verb |
| "As" | Conjunction | Not a verb |
| "The" | Article | Not a verb |
| "Performed" | Activity verb | Verb but not outcome |
| "Conducted" | Activity verb | Verb but not outcome |
| "Ran" | Activity verb | Verb but not outcome |
| "Executed" | Activity verb | Verb but not outcome |
| "Tested" | Activity verb | Verb but not outcome |
| "Reviewed" | Activity verb | Verb but not outcome |
| "Assessed" | Activity verb | Verb but not outcome |
| "Analyzed" | Activity verb | Verb but not outcome |
| "Authored" | Activity verb | Verb but not outcome — method, not result |

**Accepted outcome verb openers (non-exhaustive):**

Surfaced, Caught, Exposed, Confirmed, Eliminated, Uncovered, Built, Closed,
Prevented, Produced, Reduced, Cut, Validated, Mapped, Traced (when tracing IS
the outcome), Demonstrated, Delivered, Flagged, Automated, Designed

**Do not produce any resume content until all bullets in the Step 0 table pass
both tests. Rewrite every FAIL, re-enter the rewritten first word into the table,
confirm PASS, then proceed to Step 1.**

---

**Step 1 — Impact-first audit (mandatory extraction table — no exceptions):**

This is not a declaration checklist. It is a mechanical extraction procedure.
Do not assess bullets by impression. Do not batch-assess. Do not skip any section.

**Required output format — produce this table for every bullet before proceeding:**

| # | Section | First 4 words (verbatim) | PASS / FAIL |
|---|---|---|---|
| 1 | Configured evidence | "Achieved complete account takeover" | PASS |
| 2 | Configured evidence | "Discovered through manual code" | FAIL |
| 3 | Northwind quality review | "Caught recurring release defects" | PASS |
| ... | ... | ... | ... |

Rules for populating the table:
1. Number every bullet sequentially across the entire resume, all sections.
2. Quote the first 4 words of each bullet *verbatim* — do not paraphrase or summarize.
3. Apply the binary test to those 4 words only: does the fragment tell the reader
   something *changed*, was *found*, was *prevented*, or was *built that matters*?
   If it only tells them something was *done*, label FAIL.
4. The test applies to the 4 words as written. A bullet cannot be declared PASS based
   on what comes later in the sentence. If the first 4 words fail, the bullet fails.
5. Do not produce any resume content until the complete table exists and all FAILs
   are resolved. Rewrite every FAIL, then re-enter the rewrite into the table and
   confirm PASS before moving to Step 2.

**Why the table is mandatory:** Writing and auditing in the same pass produces
confirmation bias — bullets that were just written feel correct. The table forces
mechanical extraction that bypasses judgment. If the first 4 words must be quoted
verbatim in a visible artifact, nothing slips through on vibes.

**The test overrides any list.** If the first 4 words fail, the bullet must be
rewritten — even if the opening verb is not in the FAIL examples below.

**Common FAIL patterns (illustrative, not exhaustive):**

| Pattern | Example | Why it fails |
|---|---|---|
| Activity verb opener | "Performed taint analysis..." | Describes the work, not what it produced |
| Activity verb opener | "Conducted design reviews..." | Same — activity, not outcome |
| Activity verb opener | "Ran Semgrep across..." | Same |
| Activity verb opener | "Executed IAM testing..." | Same |
| Activity verb opener | "Tested file upload..." | Same |
| Activity verb opener | "Reviewed crypto implementations..." | Same |
| Activity verb opener | "Identified vulnerabilities..." | Sounds specific but still activity |
| Activity verb opener | "Assessed application security..." | Same |
| Method-as-subject opener | "Stored a crafted XSS payload..." | Opens with the delivery method, not the consequence achieved |
| Method-as-subject opener | "Used BloodHound to map..." | Tool is the subject; outcome is buried |
| Context-first opener | "No scanner flagged any step..." | Verification context is not impact |
| Context-first opener | "During an engagement..." | Scene-setting is not impact |
| Context-first opener | "Across 40+ services..." | Scope framing is not impact |
| Context-first opener | "As part of a threat model review..." | Same |

**PASS examples (what the first 4 words should look like):**

| First 4 words | Why it passes |
|---|---|
| "Caught business logic flaws..." | Something was found that wouldn't have been |
| "Surfaced prototype pollution in..." | Hidden risk became known |
| "Prevented authorization gaps from..." | Consequence was avoided |
| "Produced a full working PoC..." | Concrete output delivered |
| "Achieved privileged resource manipulation..." | Impact stated first |
| "Uncovered 20+ critical vulnerabilities..." | Discovery and scope immediately |
| "Cut false positives and..." | Something improved |
| "Validated IAM authorization controls..." | Confirmation is the value here |

**Step 1b — XYZ completeness audit (mandatory — runs after Step 1, before Step 2):**

Step 1 only verifies the opening 4 words. Step 1b verifies the full bullet contains all three XYZ components.
`verify-resume.mjs` does NOT check Y and Z — it only checks verb openers and bold placement. This step must be run manually on every bullet. A green automated verifier run does NOT mean Step 1b has passed.

**Required output format — produce this table for every bullet:**

| # | Section | Bullet (first 6 words) | X? | Y (evidence)? | Z (method)? | PASS/FAIL |
|---|---|---|---|---|---|---|
| 1 | BV Detection | "Built log analysis detection queries..." | ✓ | ✓ 4 gap classes | ✓ CloudWatch Insights | PASS |
| 2 | Blue Maple | "Surfaced recurring workflow failures..." | ✓ | ✓ 6 systems | ✗ no method | **FAIL** |
| ... | ... | ... | ... | ... | ... | ... |

**What counts for each component:**

- **X (outcome):** Opening clause names what changed, was found, was prevented, or was built. If you can replace it with "did security work" and lose nothing — X is absent or too weak.
- **Y (evidence):** Scope count, severity class, system name, metric, consequence, or "no scanner flagged it." Not required to be a number — "across production AWS services", "high-severity", "in a multi-tenant SaaS" all count. Must be specific enough to be believable.
- **Z (method):** Named tool, technique, approach, or workflow. "via Burp Suite Pro", "by tracing source-to-sink through a 9-language codebase", "through API parameter manipulation and identifier substitution" — all valid. "via manual testing" or "through analysis" do NOT count — too vague. Must be specific enough that a technical hiring manager can picture what you actually did.

**Common Z-absent failures:**

| Bullet | Problem | Fix |
|---|---|---|
| "Surfaced 20+ vulns across 6 apps including SQLi, XSS, CSRF" | No method | Add: "confirmed each via manual Burp Suite Pro testing, not scanner output" |
| "Exposed IDOR in a multi-tenant SaaS; confirmed PII access" | No method | Add: "via API parameter manipulation and identifier substitution" |
| "Delivered 5+ secure design reviews; validated trust boundaries" | Method vague | Name the approach: "using STRIDE analysis and trust zone mapping" |

**Common Y-absent failures:**

| Bullet | Problem | Fix |
|---|---|---|
| "Built a Python framework for endpoint discovery" | No scope/outcome | Add: "across 40+ services; reduced per-engagement mapping overhead" |
| "Caught bypasses using IAM trust relationships" | Scope missing | Add: "5+ AuthN/AuthZ bypasses across production AWS services" |

**Gate — hard stop:**

Do not proceed to Step 2 until the table exists for every bullet, every FAIL is rewritten, and every rewrite is re-entered into the table and confirmed PASS.

---

**Step 2 — Structural integrity test (binary — no exceptions):**

Two questions. Both must be YES. If either is NO, rewrite before proceeding.

**Q1: Does the opening clause state what changed, what was found, what was prevented,
or what was delivered — without requiring the reader to reach the semicolon to understand it?**

- YES = the verb and its direct object together name the outcome
- NO = the outcome is buried after a context phrase, a method clause, or a scope qualifier

**Q2: Is it clear from this bullet alone that *you* did this — not a team, a tool, or a process?**

- YES = individual action verb, no "assisted", "supported", "helped", "collaborated on"
- NO = the bullet could describe a team output; agency is absent or ambiguous

If Q1 is YES and Q2 is YES → PASS. Move to Step 3.
If either is NO → rewrite. Re-run both questions on the rewrite before moving on.

**The headcount test (apply when Q1 passes but something still feels weak):**
Remove this bullet and replace it with "Performed security testing in [this domain]."
Would a reader lose any meaningful information? If not, the bullet isn't earning its place.
Add the specific finding, the specific consequence, or the specific mechanism — whichever
is missing — until removing the bullet would genuinely cost the reader something.

**Step 3 — Structural freshness check:**

No bullet is a preserved-and-polished version of the original library bullet. Each
was written from the "what changed?" question, not from the original sentence structure.
If the new bullet has the same subject-verb-object shape as the library bullet, it was
polished, not rewritten. Start over from the question.

**Duplicate stat scan — mandatory before handoff:**

Scan all bullets across the entire resume for the same metric, scope count, or stat appearing more than once. Each number or claim must appear only at its strongest evidence point.

| Wrong | Right |
|---|---|
| "10+ high-risk attack paths with zero monitoring signal" in Detection bullet AND Cloud Security bullet | Keep it only in the Detection category (where detection coverage is the primary evidence); restore offensive framing to Cloud Security bullet |
| The same volume metric in Summary and an Experience bullet | Summary can reference it once; the strongest evidence point is canonical; do not repeat identically |

Duplicate stats dilute the credibility of each instance and make the resume feel padded. One stat, one home, its strongest context.

**Humanizer passes complete:**
- [ ] Pass 1 — Pattern scan complete (all flagged patterns fixed)
- [ ] Pass 2 — Anti-AI audit complete (rhythm, copula, stacked hedges addressed)
- [ ] **Years claim verified** — summary MUST open with a years figure regardless of whether the JD stated a requirement. Verify: (a) a years figure is present, (b) it matches the candidate's actual calculated tenure from the library, (c) if the JD stated a higher requirement, the figure meets or exceeds it. A summary with no years figure is a hard failure.
- [ ] **Keyword coverage audit table produced** — all 10 keywords resolve to: in-bullet+bolded, skills-grid-only, or gap. No keyword left unresolved. No in-bullet keyword without a `boldKeyword` assignment in the schema.

**Handoff to layout skill:**
- [ ] **Full-time path:** hand off to `resume-layout`
- [ ] **Contract path:** hand off to `resume-layout-contract` (do NOT use `resume-layout`)
- [ ] Layout template name confirmed (matches Checkpoint 1 approval)
- [ ] Output schema fully populated — all required fields present, no placeholders
- [ ] `content_style` set per role (flat or categorized) — not left ambiguous
- [ ] For contract path: every engagement has an `environment_line` field populated
- [ ] Variant label chosen if multiple versions are being generated
- [ ] For batch: one schema block per job, each with its own template + variant label

---

## Reference Files

| File | When to Read |
|---|---|
| `references/library-schema.md` | Phase 0 — experience library data structure |
| `references/action-verbs.md` | Phase 4 — selecting strong opening verbs |
| `references/branching-questions.md` | Phase 2.5 — experience discovery |
| `references/matching-strategies.md` | Phase 3 — confidence scoring |
| `references/humanizer.md` | Phase 4 — output QA, both passes |
| `references/multi-job-workflow.md` | When user provides 2+ JDs |
| `resume-layout` skill | Phase 2 — named layout templates and section ordering |
| `references/ats-keywords.md` | Phase 1 & 4 — ATS keyword reference by role |
| `references/impact-examples.md` | Phase 4 — bullet pattern and evidence reference |

---

## Error Handling

- **No resume provided:** Ask for at least one before proceeding. Do not guess.
- **JD is vague:** Extract what's available, note low-confidence signals, ask user to clarify seniority level.
- **Research fails:** Fall back to JD-only analysis; note this in Role Intelligence Summary.
- **Low match confidence overall:** Surface gaps honestly; recommend discovery phase; never pad.
- **Too much content (>2 pages):** Rank bullets by JD relevance and present pruning options to user — never auto-cut. **A 2-page resume is a fully acceptable, professional output.** Do not aggressively triage content to force 1-page. The goal is: fit everything relevant on 2 pages maximum, with 1 page as a stretch goal only when content is genuinely thin. Never sacrifice a high-relevance bullet to hit 1 page.
- **DOCX/PDF generation fails:** Fall back to clean markdown; note the failure.
- **Ambiguous role consolidation:** Present two options with rationale; let user decide; remember the preference.
