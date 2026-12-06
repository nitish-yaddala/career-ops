---
name: resume-layout
description: >
  Full-time resume layout and DOCX rendering engine. Called by resume-workflow (full-time
  path) at Phase 4 after resume-tailoring generates content. Do not trigger directly for
  end-user resume requests — use resume-workflow as the entry point. Do not use for
  contract resumes; resume-layout-contract handles all contract rendering. If
  resume-workflow is unavailable, trigger this skill when a full-time resume needs
  to be assembled, rendered, or formatted: "create resume", "generate resume",
  "format resume", "finalize resume", "build resume output".
---

# Resume Layout Skill

Single canonical template for all resume output. Every resume generated must follow
this formatting spec. Section order is context-driven via named templates (see below).
No improvised layout. No decorative elements not defined here.

Follow `candidate-context.md` before rendering. Run
`node candidate-context.mjs --json`, use `context.header`, and write only below
`context.paths.output_root.absolute`.

---

## Intake Schema (from resume-tailoring Phase 4)

`resume-layout` expects the following schema from `resume-tailoring`. Do not begin
rendering until all required fields are confirmed.

```
layout_template:   [industry-standard | consulting | cert-led | new-grad | research]
company:           [exact company name]
role_shorthand:    [2–3 word hyphenated abbreviation]
generation_date:   [YYYY-MM-DD]
variant:           [optional framing label]

sections:          [ordered list per template — confirmed at Checkpoint 1]
header:
  name:            [full name]
  title:           [target role title from JD]
  location:        [target role city, state]
  contact:         [email · phone · linkedin · github if applicable]
summary:           [3–4 line text block]
experience:        [array of role blocks]
  each role:
    company:       [exact as held]
    title:         [held title + optional clarifier]
    dates:         [Mon YYYY – Mon YYYY or Present]
    location:      [city/state or Remote]
    content_style: [flat | categorized]
    bullets:       [array of strings or bold objects — if flat; see Selective Bolding Rules for bold object format]
    categories:    [array of {label, bullets[]} — if categorized]
skills:            [array of [label, value] pairs — fed directly to skillsGrid()]
education:         [array of {degree, institution, date}]
certifications:    [array of strings — omit key if none]
projects:          [array of {name, bullets[]} — omit key if not JD-relevant]
evidence_section:  [{title: context.evidence.title, entries: [{title, context, bullets[]}]} — omit when context.evidence.include is false]
```

If any required field is missing, ask `resume-tailoring` to complete it before rendering.

---

## Section Inventory

| Section | Required? | Include when |
|---|---|---|
| Summary | Always | Always |
| Experience | Always | Always |
| Skills | Always | Always |
| Education | Always | Always |
| Certifications | Conditional | Person has certifications |
| Configured evidence | Conditional | Include only when `context.evidence.include` is true and supported entries fit the JD |
| Projects | Conditional | Directly relevant to the JD |

> The canonical evidence title is `context.evidence.title`. Do not replace it with
> a remembered security-specific heading or create a competing evidence section.
| Publications | Conditional | Research or academic role, or user has published public write-ups / CVE disclosures |
| Talks | Conditional | User has conference or public speaking history |
| Open Source | Conditional | User has public repos or meaningful contributions relevant to the JD |
| Awards / Recognition | Conditional | Supported formal recognition relevant to the JD |

**No empty sections.** If a section has no content, omit it entirely — including the header.

**Section flexibility:** Introduce a new section only when supported evidence adds
clear role signal. Never duplicate or rename the configured evidence section.

---

## Role Templates (Section Order)

Choose the named template that best matches the JD. Record the template name used
in the output filename (see File Naming). This makes variant tracking explicit.

---

### TEMPLATE: industry-standard
*Most industry engineering and security roles.*

```
Summary → Configured evidence (if included) → Experience → Skills → Education → Certifications → Projects
```

---

### TEMPLATE: consulting
*Client-facing, advisory, or field consulting roles where breadth and delivery matter.*

```
Summary → Configured evidence (if included) → Experience → Certifications → Skills → Education → Projects
```

---

### TEMPLATE: cert-led
*GRC, compliance, or roles where certifications are the primary qualification signal.*

```
Summary → Certifications → Experience → Skills → Education
```

---

### TEMPLATE: new-grad
*Limited or no professional experience; education and projects carry the weight.*

```
Summary → Education → Skills → Projects → Experience
```

---

### TEMPLATE: research
*Academic, research, or publications-heavy roles.*

```
Summary → Publications → Experience → Skills → Education
```

---

**Guiding principle:** Put what the hiring manager cares most about first. When in
doubt between two templates, pick the one where the strongest evidence appears earliest.

**Top-third rule:** Hiring managers scan F-pattern — the top third of the first page
determines whether they continue reading. After rendering, verify:
- Summary occupies lines 1–4 maximum.
- Configured evidence (when included) starts no lower than line 8 and is fully visible
  without scrolling at 100% zoom.
- If configured evidence is pushed below the fold by a long summary, compress the summary
  to 3 lines before any other triage action. The summary introduces; the findings prove.
  Never let the introduction crowd out the evidence.

---

## The Template Structure

```
                    [FULL NAME — ALL CAPS]                    ← centered, bold, large
                      [Target Role Title]                    ← centered, muted — NO location here
     [City, State]  ·  [email]  ·  [phone]  ·  [linkedin]  ← centered, light — location IS here
                                                            ← NO rule here. Contact line has no border.
                                                              First section header border is the separator.

SUMMARY
────────────────────────────────────────────────────────
[3–4 lines, justified.]

[CONFIGURED EVIDENCE TITLE]               ← use context.evidence.title when included
────────────────────────────────────────────────────────
[Finding Title]                           [Company / Context]
  • [What was found and how — manual discovery, no scanner flagged it]
  • [Full exploit chain: entry point → pivot → impact]
  • [Last bullet of each finding has spacing.after: 20pt]

EXPERIENCE
────────────────────────────────────────────────────────
[Company Name]                            [City, State / Remote]
[Job Title]                               [Mon YYYY – Mon YYYY]
  • [Bullet — justified. Two clauses joined by semicolon, not hyphen.]
  • [Bullet with **bolded impact clause** if it's one of the 2–3 strongest]
  • [Bullet — last bullet of role has spacing.after: 20pt]

SKILLS
────────────────────────────────────────────────────────
[Category]:  [values]          |    [Category]:  [values]
[Category]:  [values]          |    [Category]:  [values]
[Last category spans full width if odd number]

EDUCATION
────────────────────────────────────────────────────────
[Degree, Field of Study]                  [Mon YYYY]
[Institution Name]

CERTIFICATIONS
────────────────────────────────────────────────────────
[Full Name (Abbrev)] - [Issuer]

PROJECTS
────────────────────────────────────────────────────────
[Project Name]
  • [Bullet: context → method → outcome]
```

---

## Header Rules

- **Alignment:** All three header lines centered (`AlignmentType.CENTER`). Body content below is left-aligned — the centered header creates a clean visual zone distinct from the rest of the resume.
- **Name:** Full legal or preferred name. ALL CAPS — every letter uppercase. No credentials on the name line.
- **Role title line:** Target role's exact title from the JD — not the held title. **NO location on this line. Location belongs on the contact line.**
- **Contact line:** render `context.header.items` in order with `·` separators. Omit
  empty items. Never require a portfolio, phone, social URL, or location not configured.
- **Location:** use `context.header.location`. Do not substitute a remembered value.
- **NO border or rule under the contact line — EVER.** This is a hard rule with zero exceptions. The contact line paragraph must never have a `border` property. The first section header's bottom border is the only visual separator in the resume header area. Do not add any border, rule, or underline to the contact line under any circumstance.
- **Spacing:** Name `after: HDR_NAME_AFTER (80 DXA = 4pt)`, role title `after: HDR_TITLE_AFTER (80 DXA = 4pt)`, contact `after: HDR_CONTACT_AFTER (100 DXA = 5pt)`. All three lines: `before: 0`, `line: HDR_LINE (240)`, `lineRule: LINE_RULE`. All values from constants block — no inline literals.
- **No objective statement.** No "References available upon request." No tagline.

---

## Visual Hierarchy Rules

### Selective bolding in bullets
Bolding rules are defined in `resume-tailoring`. `resume-layout` renders bold as passed in the schema.

The `bks(text, keywords, afterPt)` helper (defined in the Helpers section below) handles all bold bullet rendering. It accepts one keyword string or an array of keyword strings, splits the bullet at each match, and renders each bolded phrase as a separate `TextRun` — **preserving all spaces at TextRun boundaries exactly as they appear in the source string**. Never trim the pre- or post-keyword runs; the space before and after the keyword is part of those runs.

**Usage:**
```javascript
// Single keyword
bks('Surfaced 100+ vulnerabilities through penetration testing of APIs', 'penetration testing', 0)

// Multiple keywords in one bullet
bks('Eliminated recurring risk by authoring custom SAST rules integrated into CI/CD pipelines', ['SAST', 'CI/CD pipelines'], 0)

// No bold — plain bullet (schema entry is a plain string)
bullet('Closed coverage across all 14 IAM Mandatory Test Cases', 0)
```

The schema passes bullets as either a plain string (no bold) or an object:
```
{ text: "full bullet text", boldKeyword: "single phrase" }
{ text: "full bullet text", boldKeywords: ["phrase one", "phrase two"] }
```
Plain string → `bullet()`. Object with `boldKeyword` → `bks(text, boldKeyword, after)`. Object with `boldKeywords` array → `bks(text, boldKeywords, after)`.

**Space preservation is mandatory.** If rendered output shows `EnforcedAPI governance` or `cloud securitycontrols` (words running together at a bold boundary), the `bks()` implementation is trimming runs incorrectly. The fix is always: slice at the raw `indexOf()` position with no trimming of the surrounding text. See the `bks()` definition in the Helpers section for the correct implementation.

### Match score output
After delivering the resume, always append the Match Matrix in the format defined in `resume-tailoring`. This is a required deliverable — not optional.

---

## Experience Block Rules

Each role is a two-row header followed by content. Content style is chosen per role.

### Role header (always)

```
Row 1:  [Company Name]  (bold)              [City, State / Remote]  (right-aligned, muted)
Row 2:  [Job Title]  (normal, muted)        [Mon YYYY – Mon YYYY]   (right-aligned, muted)
```

- Company name: exactly as held — immutable.
- Title: held title first. Any industry-standard clarifier requires 80%+
  responsibility overlap and must preserve the held title.
- Dates: `Mon YYYY – Mon YYYY` or `Mon YYYY – Present`. Consistent abbreviation throughout.
- Blank line between each role block.

**DOCX alignment:** Use an invisible borderless two-column table for each header row —
NOT tab stops. Tab stops render inconsistently across Word, Google Docs, and LibreOffice.

---

### Option A — Flat bullets (default)

Use when a role has one cohesive work stream, or fewer than 3 distinct areas.

```
Northwind Studio                                       Remote
Quality Engineer                            Jun 2023 – Present

  • Bullet 1
  • Bullet 2
  • Bullet 3
```

- 3–10 bullets per role (flat style). Hard cap of 10 matches the resume-tailoring skill.
  In practice, aim for 4–6 for older or shorter roles; 6–10 for the most recent role
  with broad scope. Every bullet must still earn its place — do not pad to hit a number.
- For categorized style (Option B): 2–4 bullets per category, max 3 categories, max 10
  bullets total across the role — same hard cap as flat.
- No inline bold inside bullets **except for JD keyword bolding via the Selective Bolding Rules** (see Visual Hierarchy Rules section). Bold is only permitted inside bullets when applied by `bks()` to a top-10 JD keyword at its strongest evidence point. No other inline emphasis anywhere in bullets. No sub-bullets.
- Bullet text must contain only standard punctuation: period, comma, semicolon, colon,
  parentheses, forward slash. No hyphens as clause connectors, no arrows, no stars,
  no pipes, no special unicode symbols.
- To connect two clauses within a bullet, use a semicolon — not a hyphen, not an em dash.
  Example: "Built a reusable audit workflow; cut review time by 30%" not
  "Built a reusable audit workflow - cut review time by 30%".
- Hyphens are only acceptable inside compound words or technical terms (e.g., "source-to-sink",
  "post-remediation", "C/C++", "auth/authz").

---

### Option B — Category labels with grouped bullets

Use only when a role has 3+ clearly distinct work streams.

```
Northwind Studio                                       Remote
Quality Engineer                            Jun 2023 – Present

  Release Quality
  • Bullet 1
  • Bullet 2

  Workflow Automation
  • Bullet 1
  • Bullet 2

  Partner Enablement
  • Bullet 1
  • Bullet 2
```

**Category label rules:**
- Plain bold text, no bullet character, indented to align with bullet text.
- Max 3 category labels per role.
- Minimum 2 bullets per category — a single bullet under a label is worse than no label.
- Label names scannable in under a second and specific to the real workstream.
- ATS-safe: plain bold paragraph, no special characters, no nested tables or lists.

**When NOT to use category labels:**
- Fewer than 3 distinct streams
- All bullets are the same type of work
- Any category would have only 1 bullet
- Page space is tight — labels are the first thing cut (see Content Triage)

---

## Skills Section Rules

### Layout: two-column grid

Categories are paired left-right in a two-column grid.

**DOCX rendering** (`resume-layout` / `skillsGrid()`): bold label, plain value — handled automatically by the renderer.

**`resume.md` markdown**: NO bold on category names — plain text only. Format: `Category: items | Category: items` on one line per pair. Zero `**` markers anywhere in the Skills section.

```
Research: Interviews, Usability Testing   Delivery: Prototyping, Design Systems
Analysis: SQL, Experiment Design          Tools: Figma, Documentation Platform
```

- Odd number of categories: last one spans full width.
- Do NOT right-align values. Do NOT single-column list.
- Max 6–8 items per category. No ratings, bars, or icons.

### ATS safety for Skills

- Invisible borderless table in DOCX — ATS reads cells sequentially, all text captured.
- No visible borders. No icons or special characters inside values.
- Spell out acronyms on first use: `Amazon Web Services (AWS)`.

### Conditional category examples

Derive categories from the JD and supported candidate material. The following security
and engineering categories are examples only and may be used only for that domain.

| Category | Example contents |
|---|---|
| `Security Testing` | Burp Suite, Nmap, Metasploit, Semgrep, custom fuzzers |
| `Cloud & Infrastructure` | AWS (IAM, S3, Lambda, CloudTrail), GCP, Terraform |
| `Frameworks & Standards` | OWASP Top 10, CVSS, STRIDE, MITRE ATT&CK, PASTA |
| `Languages` | Python, JavaScript/TypeScript, Java, C/C++, Bash |
| `Tools & Platforms` | ScoutSuite, Jira, Confluence, Burp Suite Pro, Kali Linux |

---

## Education Block Rules

```
[Degree, Field of Study]                  [Mon YYYY]   ← right-aligned, muted
[Institution Name]                                      ← muted
```

- Degree: `Master of Science`, `Bachelor of Technology`, etc. — no abbreviations.
- Dates: graduation month/year only.
- GPA: only if 3.5+ and role context makes it relevant. Omit otherwise.
- Coursework: omit unless entry-level and courses fill an experience gap.

**DOCX alignment:** Same invisible two-column table as experience headers.

---

## Certifications Block Rules

**CRITICAL — rendering rules:**
- Certifications MUST be a bullet list in `resume.md`. Never use inline dot-separated format (`OSCP · PNPT · CC`). The HTML renderer will not recognize inline format and verify-visual.mjs will fail with "no bullet items found". Use `- OSCP - Offensive Security Certified Professional (Offensive Security)` etc.
- The `## Certifications` section header must be present as a standalone line above the bullet list.
- **Extra-Curriculars is a banned section.** The HTML renderer does not recognize `## Extra-Curriculars` — it produces content integrity failures. If draft content exists in an extra-curriculars section, either move relevant items to Projects or remove entirely. Never include this section in resume.md.

- One per line: `[Full Name (Abbrev)] — [Issuer], [YYYY]`
- In-progress: `[Full Name (Abbrev)] — [Issuer], In Progress`
- Separator between cert name and issuer is ` — ` (space-hyphen-space) — acceptable here
  because certifications are structured label fields, not sentence prose. The hyphen-as-clause-
  connector ban applies only to body content: bullets, summary, and any running sentence text.
  In certs, role headers, and other structured metadata fields, hyphens and separators are fine.
- Omit entirely if no certifications exist.

---

## Projects Block Rules

- Only include if directly relevant to the JD's technical scope.
- Project name: bold standalone line, no date or company.
- 1–3 bullets per project. Format: context → method → outcome.
- First cut in content triage — see below.

---

## Publications Block Rules

*(Only applies to `research` template. Omit entirely for all other templates.)*

```
PUBLICATIONS
────────────────────────────────────────────────────────
[Paper Title]
[Venue / Journal Name]  |  [Mon YYYY]
[Co-authors if applicable — omit if sole author]

[Repeat for each publication, reverse-chronological]
```

- Title: exact published title. No paraphrasing.
- Venue: full conference or journal name first, then abbreviation in parentheses:
  `IEEE Symposium on Security and Privacy (S&P)`.
- Dates: publication month and year only.
- Co-authors: list if 3 or fewer total authors. If 4+, write `[First Author] et al.`
  and note your contribution: `(Second Author)`.
- Max 5 publications. If more exist, list the 5 most relevant to the JD.
- No abstracts, no DOI links, no citation counts — keep it scannable.
- DOCX: title bold, venue and date in muted gray (`#555555`), same spacing pattern
  as education blocks.

---

## Content Triage (Page Length Management)

**Content-first approach:** Generate ALL relevant, high-signal content before trimming. Never self-censor during writing. Once the full draft is written, apply triage to reach the target page count. A bullet that should exist but wasn't written is harder to recover than a bullet that was written and trimmed.

**Page length philosophy: 2 pages is the professional standard. 1 page is a stretch goal only.**

A resume with 3+ years of relevant experience across multiple roles is expected to run 2 pages. Never sacrifice a high-relevance bullet, a key section, or meaningful content to force the resume onto 1 page. Forced brevity that removes relevant signal actively harms the candidate.

**The correct target:** Fit all relevant content on 2 pages maximum. Cut only when the resume exceeds 2 pages.

**When NOT to triage:** If the resume fits on 2 pages or fewer at Tier A font, stop. Do not cut anything. Deliver the content as written.

**When to triage:** Content exceeds 2 pages after Tier B font is applied. Only then cut in this exact priority order.

When content exceeds page limits, cut in this exact priority order.
Never cut from a higher-priority tier before exhausting the tier below it.

```
Tier 1 — Cut first (no content loss):
  • Reduce summary from 4 lines to 3
  • Convert categorized roles to flat bullets only when the labels are not needed to
    preserve comprehension. Do not key this decision to a specific employer.

Tier 2 — Cut next (low-value content):
  • Entire Projects section
  • Individual project entries (least JD-relevant first)
  • Configured evidence: compress by affinity and remove the weakest duplicate proof
    only when page pressure requires it

Tier 3 — Trim bullets (reduce, not eliminate):
  • Oldest role: reduce to 2–3 bullets
  • Mid role: reduce to 3–4 bullets
  • Most recent role: protect — minimum 4 bullets

Tier 4 — Last resort only:
  • Remove one certification (least role-relevant first; never remove one the JD names)
  • Reduce skills grid by one category — drop the least JD-relevant one;
    never drop a Must Have category
```

**Never:** Cut the most recent role below 4 bullets. Never remove Education or Summary.
**Never:** Cut to hit 1 page if content genuinely warrants 2.
**Never:** Auto-cut any content without presenting the tradeoff to the user first.

**Partial-page rule — avoid awkward bleeds:**

If the resume runs to a second page, that second page must be at least 40% filled. A second page that contains only 2–4 lines of content (e.g., just Education and Certifications) looks worse than a tight single page, and signals poor judgment to the reader.

If page 2 would be less than 40% full after triage:
1. Try to pull content back to page 1 first — tighten spacing, apply Tier B font, trim summary to 3 lines
2. If still spilling to a near-empty page 2 → cut to 1 page by removing the lowest-JD-relevance content last (follow triage order)
3. Never leave a page that is less than ~40% filled — it is always better to have a full single page than an almost-empty second page

The goal is clean page breaks: either a solid 1 page, or a 2-page resume where both pages carry meaningful content.

---

## ATS Hardening Rules

Apply these to every resume output, regardless of template or format.

### Section header synonyms

Some ATS systems expect specific section keywords. Use the primary label by default;
add the synonym parenthetically only if the JD uses non-standard terminology.

| Primary label | Acceptable ATS synonyms |
|---|---|
| `EXPERIENCE` | `WORK EXPERIENCE`, `PROFESSIONAL EXPERIENCE`, `EMPLOYMENT` |
| `SKILLS` | `TECHNICAL SKILLS`, `CORE COMPETENCIES` |
| `EDUCATION` | `ACADEMIC BACKGROUND` |
| `CERTIFICATIONS` | `LICENSES & CERTIFICATIONS`, `CREDENTIALS` |
| `PROJECTS` | `KEY PROJECTS`, `SELECTED PROJECTS` |
| `SUMMARY` | `PROFESSIONAL SUMMARY`, `PROFILE` |

Default: always use the primary label. Only switch if there is a specific reason
(e.g., JD uses "Core Competencies" explicitly).

### Banned characters (ATS corruption risk)

These characters are safe in Word visually but cause ATS parse failures or garbled text:

| Character | Risk | Replace with |
|---|---|---|
| Em dash `—` | High — often parsed as garbage | Hyphen ` - ` or semicolon `;` |
| Curly quotes `" "` | Medium — encoding corruption | Straight quotes `"` or omit |
| Arrows `→` `►` | High — stripped or garbled | Plain text: `to`, `>` |
| Bullet variants `▪ ▸ ◆` | High — not parsed as list items | Standard `•` only |
| Ampersand `&` in section headers | Medium — some parsers miss it | Write out `and` in headers only |

**Exception:** Preserve punctuation that is part of an official company, credential,
or publication title. Avoid em dashes in authored bullets, summary, and skill values.

### Acronym rules

- Spell out on first use in Skills and Education sections: `Offensive Security Certified Professional (OSCP)`.
- In experience bullets: spell out only if a non-technical recruiter would search the full term.
- Mirror the JD's exact evidence-backed keyword phrasing.
- Never sacrifice bullet readability for ATS keyword density. One natural appearance per keyword is enough.

### File format

- Always deliver `.docx` as the primary file — widest ATS compatibility.
- If markdown is also delivered, note it is for human review only, not ATS submission.
- Never submit `.pages`, `.odt`, or Google Docs export as primary.

---

## Output File Naming

Use the filename produced by the existing generator from the configured candidate name.
Do not embed a candidate name, company, role, local path, or private identifier in this
shared rule file.

---

## Typography and Whitespace (Markdown / Plain Text)

- Section headers: ALL CAPS, followed by `────` rule (~56 chars) on the next line.
- Skills: `Label:  Value` pairs approximated side-by-side; single column fallback if width is limited.
- Bullets: `•`, two-space indent.
- Role headers: company/title left, location/date right (spaces to approximate).
- One blank line between role blocks. No double blank lines elsewhere.
- No bold or asterisks inside bullet text or summary.

---

## Typography and Whitespace (DOCX Output)

Read `/mnt/skills/public/docx/SKILL.md` first, then apply the spec below.
**All values in this section are production-validated. Copy constants and helpers verbatim. No improvised values.**

---

### Page setup

- US Letter (8.5" × 11") — always set explicitly; docx library defaults to A4.
- Margins: top 580, right 864, bottom 432, left 864 DXA (~0.40" T, 0.60" L/R, ~0.30" B).
- `CW` must always be derived: `CW = PAGE_W - MARGIN * 2 = 12240 - 864 - 864 = 10512`. Never hardcode.
- LibreOffice adds ~15–20pt phantom padding per page vs DOCX spec. Validate page count visually after rendering — pdftoppm is not available in Claude.ai; estimate from line count and font tier if no rendered preview is available.

---

### Two-tier font system

**Tier A (10pt) is always the default.** Use Tier B only if Tier A overflows after content triage. Never go below 9.5pt. Never adjust margins to recover space — triage content instead.

**Tier selection sequence:**
1. Generate at Tier A → validate page count (visually if rendered; estimate from density if not)
2. If ≤ 2 pages → done. Do not triage.
3. If > 2 pages → switch to Tier B → regenerate → validate again
4. If still > 2 pages at Tier B → triage content per Content Triage section above
5. Never go below Tier B font values under any circumstance

---

### Complete constants block — copy verbatim into every generator script

```javascript
// ═══════════════════════════════════════════════════════════════
// ALL LAYOUT VALUES MUST COME FROM THIS BLOCK. NO INLINE LITERALS.
// Active tier: A (10pt). To switch to Tier B change only the values
// marked "| Tier B:" — everything else stays identical.
// Units: DXA = 1/1440in | TWA = 1/20pt | half-pts = font size unit
// ═══════════════════════════════════════════════════════════════

// ── Page & margins (fixed across both tiers) ─────────────────────
const PAGE_W   = 12240;  // 8.5in US Letter
const PAGE_H   = 15840;  // 11in
const MARGIN   = 864;    // 0.6in left/right
const MARGIN_T = 580;    // ~0.40in top
const MARGIN_B = 432;    // ~0.30in bottom
const CW       = PAGE_W - MARGIN * 2;  // 10512 DXA — always derive

// ── Font (Tier A = 10pt) ─────────────────────────────────────────
// Tier B values shown in comments. Change ONLY these 7 constants to switch tiers.
// HIERARCHY RULE: SECTION_SIZE > COMPANY_SIZE > BODY_SIZE always.
// Section headers use ALL CAPS + bold + accent border for additional dominance.
const FONT             = 'Calibri';
const NAME_SIZE        = 30;            // 15pt    | Tier B: 28 (14pt)
const TITLE_SIZE       = 20;            // 10pt    | Tier B: 18 (9pt)
const CONTACT_SIZE     = 18;            //  9pt    | Tier B: 16 (8pt)   — always BODY_SIZE - 2
const SECTION_SIZE     = 22;            // 11pt    | Tier B: 21 (10.5pt) — must be > COMPANY_SIZE
const BODY_SIZE        = 20;            // 10pt    | Tier B: 19 (9.5pt)
const COMPANY_SIZE     = BODY_SIZE + 1; // 10.5pt bold | Tier B: 20 (10pt) — must be > BODY_SIZE, < SECTION_SIZE
const FINDING_CTX_SIZE = BODY_SIZE - 2; //  9pt italic — finding context right cell (derived)

// ── Line spacing (Tier A = 270) ───────────────────────────────────
// Ratio LINE/BODY_SIZE must stay 1.25–1.45.
// Tier A: 270/20 = 13.5pt = 1.35×  |  Tier B: 240/19 = 12.6pt = 1.26×
const LINE      = 270;      // Tier B: 240
const LINE_RULE = 'exact';  // NEVER omit — causes phantom page overflow

// ── Bullet indent (fixed across both tiers) ──────────────────────
// BULLET_HANGING must always = BULLET_LEFT / 2
const BULLET_LEFT    = 360;  // DXA
const BULLET_HANGING = 180;  // DXA

// ── Column split ─────────────────────────────────────────────────
const EXP_LEFT_PCT = 0.74;  // 74% left (company/title) / 26% right (location/dates)

// ── Colors ───────────────────────────────────────────────────────
// Hierarchy darkest→lightest: BODY/COMPANY → LABEL → META → ENV/CTX → CONTACT
// RULE_COLOR is accent only — section header bottom borders. Never on text.
// No # prefix — docx border fields reject it.
const NAME_COLOR         = '1A1A1A';  // header name — near-black
const SECTION_COLOR      = '131A22';  // section headers — near-black, cool tint
const BODY_COLOR         = '111111';  // all body text and bullets
const COMPANY_COLOR      = '111111';  // engagement company names
const LABEL_COLOR        = '333333';  // category labels (bold italic)
const META_COLOR         = '444444';  // job titles, dates, locations, institution names
const ENV_COLOR          = '555555';  // environment line values (italic)
const FINDING_CTX_COLOR  = '555555';  // finding context right cell (italic)
const TITLE_COLOR        = '555555';  // header role title | city line
const CONTACT_COLOR      = '606060';  // contact line — raised from 777777 (too light at 10pt)
const RULE_COLOR         = 'C2541A';  // burnt orange accent — section header rules ONLY
// **Alternative accent color:** `#2E75B6` (professional blue) — use when the orange brand does not fit the company/role culture. Swap `#C2541A` → `#2E75B6` everywhere in the CSS block.

// ── Header spacing (DXA) ─────────────────────────────────────────
// Header paragraphs use HDR_LINE=240, not LINE — name at 15pt needs less height.
const HDR_LINE          = 240;
const HDR_NAME_AFTER    =  80;   // 4pt — gap below name
const HDR_TITLE_AFTER   =  80;   // 4pt — gap below role title | city
const HDR_CONTACT_AFTER = 100;   // 5pt — gap below contact line (last line before first section)

// ── Section header spacing (TWA = 1/20pt, NOT DXA) ───────────────
// Bottom border rule is the primary separator. Spacing is secondary.
const SEC_HDR_BEFORE =  80;  // 4pt TWA — clear breathing above each section
const SEC_HDR_AFTER  =  30;  // 1.5pt TWA — small breath below rule before first content line

// ── Summary spacing ───────────────────────────────────────────────
const SUMMARY_AFTER = 0;  // next section's SEC_HDR_BEFORE provides the gap

// ── Finding block spacing (DXA) ──────────────────────────────────
const FINDING_TITLE_AFTER =  30;  // 1.5pt — title row to first bullet
const FINDING_GAP_BETWEEN =  60;  // 3pt — last bullet of non-final finding to next finding title
const FINDING_GAP_LAST    =  80;  // 4pt — last bullet of final finding to Experience header

// ── Category label spacing (DXA) ────────────────────────────────
const CAT_LABEL_BEFORE =  80;  // 4pt — above label (separates from prior subsection)
const CAT_LABEL_AFTER  =  40;  // 2pt — below label before first bullet

// ── Environment line spacing (DXA) ──────────────────────────────
const ENV_BEFORE =  20;  // 1pt — sits directly under role title row
const ENV_AFTER  =  40;  // 2pt — before first bullet or catLabel

// ── Bullet gap constants (in points — bullet() multiplies ×20 to DXA) ────────
const GAP_BULLET_NONE       = 0;  // between consecutive bullets within a subsection
const GAP_BULLET_SUBSECTION = 2;  // after last bullet of a subsection (before next catLabel)
const GAP_BULLET_ROLE       = 3;  // after last bullet of entire role block (before next engagement)

// ── Skills grid spacing (DXA) ────────────────────────────────────
const SKILL_CELL_MARGIN_R =  60;  // 3pt right margin per cell — prevents columns touching
const SKILL_CELL_AFTER    =  60;  // 3pt between skill rows

// ── Education spacing (DXA) ─────────────────────────────────────
const EDU_DEGREE_AFTER =  20;  // 1pt — degree line to institution line
const EDU_ENTRY_AFTER  =  60;  // 3pt — gap between two education entries

// ── Project spacing (DXA) ────────────────────────────────────────
const PROJECT_NAME_AFTER =  40;  // 2pt — project title to first bullet
const PROJECT_ENTRY_GAP  =  60;  // 3pt — after last bullet of a project (pass as pts: 3)

// ── Certifications spacing ────────────────────────────────────────
const CERT_AFTER = 0;  // next section's SEC_HDR_BEFORE provides gap
```

---

### Invariant rules (must hold at all times)

These are checked, not assumed:

- `LINE / BODY_SIZE` ratio: must be 1.25–1.45. Tier A: `270/20 = 13.5` ✓. Tier B: `240/19 = 12.6` ✓.
- `BULLET_HANGING` = `BULLET_LEFT / 2` always. If BULLET_LEFT ever changes, update BULLET_HANGING to match.
- `SECTION_SIZE` > `COMPANY_SIZE` > `BODY_SIZE` always. Section headers must visually dominate over subsection headings (company names, finding titles). The hierarchy is enforced by point size, not just ALL CAPS + border.
- `COMPANY_SIZE` = `BODY_SIZE + 1` (derived). Company/engagement names are one half-point step above body text but below section headers.
- `CONTACT_SIZE` = `BODY_SIZE - 2` always. Contact line is metadata, not content — one step smaller.
- `NAME_SIZE` ≥ `BODY_SIZE + 8` always. Name must visually dominate the header without question.
- `FINDING_CTX_SIZE` = `BODY_SIZE - 2` (derived inline, never declared separately).
- No # prefix on color constants — docx border fields reject the hash character.

---

### Typography table (Tier A — 10pt)

All values locked. Match the constants block exactly.

| Element | pt | docx `size` | Weight | Color constant | Alignment |
|---|---|---|---|---|---|
| Name | 15pt | 30 | Bold, ALL CAPS | `NAME_COLOR` `1A1A1A` | CENTER |
| Role title \| city | 10pt | 20 | Normal | `TITLE_COLOR` `555555` | CENTER |
| Contact line | 9pt | 18 | Normal | `CONTACT_COLOR` `606060` | CENTER — **NO border/rule/underline. Ever.** |
| Section header | 11pt | 22 | Bold, ALL CAPS | `SECTION_COLOR` `131A22` | LEFT |
| Company name | 10.5pt | 21 | Bold | `COMPANY_COLOR` `111111` | LEFT |
| Job title / institution | 10pt | 20 | Italic | `META_COLOR` `444444` | LEFT |
| Location / date | 10pt | 20 | Normal | `META_COLOR` `444444` | RIGHT (table cell) |
| Body text / bullets | 10pt | 20 | Normal | `BODY_COLOR` `111111` | JUSTIFIED |
| Bold keyword in bullet | 10pt | 20 | Bold | `BODY_COLOR` `111111` | JUSTIFIED (inline) |
| Category label (Option B) | 10pt | 20 | Bold, Italic | `LABEL_COLOR` `333333` | LEFT |
| Skill label | 10pt | 20 | Bold | `LABEL_COLOR` `333333` | LEFT |
| Environment label | 10pt | 20 | Bold | `LABEL_COLOR` `333333` | LEFT (indented to BULLET_LEFT) |
| Environment value | 10pt | 20 | Italic | `ENV_COLOR` `555555` | LEFT (indented to BULLET_LEFT) |
| Finding title | 10pt | 20 | Bold | `BODY_COLOR` `111111` | LEFT |
| Finding context | 9pt | 18 | Italic | `FINDING_CTX_COLOR` `555555` | RIGHT (table cell) |
| Section header rule | — | — | — | `RULE_COLOR` `C2541A` | bottom border only |

**Tier B differences (9.5pt):** NAME_SIZE 28 (14pt), TITLE_SIZE 18 (9pt), CONTACT_SIZE 16 (8pt), SECTION_SIZE 21 (10.5pt), BODY_SIZE 19 (9.5pt), COMPANY_SIZE 20 (10pt), FINDING_CTX_SIZE 17 (8.5pt), LINE 240.

---

### Text alignment rules

- **Summary and bullets:** `AlignmentType.JUSTIFIED` — clean right edge, reads professionally at full width.
- **Single-line content** (headers, role titles, skill labels, certs, project names): `AlignmentType.LEFT` — justified on short lines causes ugly word gaps.
- **Date/location right cells in tables:** `AlignmentType.RIGHT`.
- **Never** apply justified alignment to single-line paragraphs.

---

### Section headers

- Bold, ALL CAPS. Accent bottom border is the divider rule — no separate HR paragraph.
- Border: `BorderStyle.SINGLE, size: 6, color: RULE_COLOR ('C2541A'), space: 1`.
- Spacing: `before: SEC_HDR_BEFORE (80 TWA = 4pt)`, `after: SEC_HDR_AFTER (30 TWA = 1.5pt)`.
- These are raw TWA values passed directly to docx — not points, not DXA.
- No `characterSpacing` — never add letter spacing.

---

### Two-column alignment

- Always invisible borderless `Table` — never tab stops (break across renderers).
- All table and cell borders: `BorderStyle.NONE`.
- Cell margins: all zero.
- Left column: `EXP_LEFT_PCT` (74%) of `CW`. Right column: remaining 26%.
- Right cell content: `AlignmentType.RIGHT`.
- Used for: experience headers, finding headers, education entries.
- Skills grid uses equal 50/50 split (`colW = Math.floor(CW / 2)`).

---

### Helpers — copy verbatim into every generator script

```javascript
// Border suppression
const NONE      = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDER = { top: NONE, bottom: NONE, left: NONE, right: NONE };

// TextRun at body size/color — opts override any field
function txt(text, opts) {
  return new TextRun(Object.assign({ text, font: FONT, size: BODY_SIZE, color: BODY_COLOR }, opts || {}));
}

// Section header — ALL CAPS, bold, accent bottom border
function hdr(text) {
  return new Paragraph({
    spacing: { before: SEC_HDR_BEFORE, after: SEC_HDR_AFTER, line: LINE, lineRule: LINE_RULE },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: RULE_COLOR, space: 1 } },
    children: [new TextRun({ text: text.toUpperCase(), font: FONT, size: SECTION_SIZE, bold: true, color: SECTION_COLOR })]
  });
}

// Bullet — afterPt in points (×20 = DXA internally).
// boldKw: single string or array of strings — each gets bolded at its first occurrence.
//
// CRITICAL — space preservation at TextRun boundaries:
// When splitting text around a bold keyword, the space before the keyword belongs to
// the PRE run (kept), and the space after the keyword belongs to the POST run (kept).
// Never trim the surrounding runs. The split is purely positional — slice at the exact
// index returned by indexOf(). Do not strip or modify the surrounding text.
//
// Wrong split of "Enforced API governance controls":
//   pre="Enforced" + bold="API governance" + post="controls"  → "EnforcedAPI governancecontrols"
// Correct split:
//   pre="Enforced " + bold="API governance" + post=" controls" → "Enforced API governance controls"
//
// The keyword match is exact (case-sensitive). If the keyword does not appear verbatim
// in the bullet text, fall back to plain bullet — never force a partial match.
function bks(text, keywords, afterPt) {
  afterPt = afterPt || 0;
  const kws = Array.isArray(keywords) ? keywords : [keywords];

  // Find all keyword occurrences sorted by position
  const matches = [];
  for (const kw of kws) {
    const idx = text.indexOf(kw);
    if (idx !== -1) matches.push({ idx, kw });
  }
  matches.sort((a, b) => a.idx - b.idx);

  if (matches.length === 0) {
    // Keyword not found verbatim — render as plain bullet, no bold
    return new Paragraph({
      numbering: { reference: 'bullets', level: 0 },
      spacing: { before: 0, after: afterPt * 20, line: LINE, lineRule: LINE_RULE },
      alignment: AlignmentType.JUSTIFIED,
      children: [txt(text)]
    });
  }

  // Build TextRun array, preserving all spaces at boundaries
  const children = [];
  let cursor = 0;
  for (const { idx, kw } of matches) {
    if (idx > cursor) {
      // Pre-keyword text — includes the space before the keyword
      children.push(txt(text.slice(cursor, idx)));
    }
    // Bold keyword run — exact substring, no trimming
    children.push(txt(kw, { bold: true }));
    cursor = idx + kw.length;
  }
  if (cursor < text.length) {
    // Post-keyword text — includes the space after the last keyword
    children.push(txt(text.slice(cursor)));
  }

  return new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    spacing: { before: 0, after: afterPt * 20, line: LINE, lineRule: LINE_RULE },
    alignment: AlignmentType.JUSTIFIED,
    children
  });
}

// Plain bullet — no bold. Use when schema entry is a plain string.
function bullet(text, afterPt) {
  afterPt = afterPt || 0;
  return new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    spacing: { before: 0, after: afterPt * 20, line: LINE, lineRule: LINE_RULE },
    alignment: AlignmentType.JUSTIFIED,
    children: [txt(text)]
  });
}

// Category label — bold italic, flush left, sits above a bullet group
function catLabel(text) {
  return new Paragraph({
    spacing: { before: CAT_LABEL_BEFORE, after: CAT_LABEL_AFTER, line: LINE, lineRule: LINE_RULE },
    children: [new TextRun({ text, font: FONT, size: BODY_SIZE, bold: true, italics: true, color: LABEL_COLOR })]
  });
}

// Environment line — indented to bullet level, bold label + italic values
function environmentLine(text) {
  return new Paragraph({
    spacing: { before: ENV_BEFORE, after: ENV_AFTER, line: LINE, lineRule: LINE_RULE },
    indent: { left: BULLET_LEFT },
    children: [
      new TextRun({ text: 'Environment: ', font: FONT, size: BODY_SIZE, bold: true, color: LABEL_COLOR }),
      new TextRun({ text, font: FONT, size: BODY_SIZE, italics: true, color: ENV_COLOR })
    ]
  });
}

// Invisible two-column table — lw defaults to EXP_LEFT_PCT of CW
function twoColTable(leftChildren, rightChildren, lw) {
  lw = lw || Math.floor(CW * EXP_LEFT_PCT);
  const rw = CW - lw;
  return new Table({
    width: { size: CW, type: WidthType.DXA },
    columnWidths: [lw, rw],
    borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideH: NONE, insideV: NONE },
    rows: [new TableRow({ children: [
      new TableCell({ width: { size: lw, type: WidthType.DXA }, borders: NO_BORDER,
        margins: { top:0, bottom:0, left:0, right:0 }, children: leftChildren }),
      new TableCell({ width: { size: rw, type: WidthType.DXA }, borders: NO_BORDER,
        margins: { top:0, bottom:0, left:0, right:0 }, verticalAlign: VerticalAlign.TOP, children: rightChildren }),
    ]})]
  });
}

// Engagement header — company+title left, location+dates right
function engagementHeader(client, title, loc, dates) {
  return twoColTable(
    [
      new Paragraph({ spacing: { before:0, after: EDU_DEGREE_AFTER, line: LINE, lineRule: LINE_RULE },
        children: [new TextRun({ text: client, font: FONT, size: COMPANY_SIZE, bold: true, color: COMPANY_COLOR })] }),
      new Paragraph({ spacing: { before:0, after: 0, line: LINE, lineRule: LINE_RULE },
        children: [new TextRun({ text: title, font: FONT, size: BODY_SIZE, italics: true, color: META_COLOR })] }),
    ],
    [
      new Paragraph({ spacing: { before:0, after: EDU_DEGREE_AFTER, line: LINE, lineRule: LINE_RULE },
        alignment: AlignmentType.RIGHT,
        children: [new TextRun({ text: loc, font: FONT, size: BODY_SIZE, color: META_COLOR })] }),
      new Paragraph({ spacing: { before:0, after: 0, line: LINE, lineRule: LINE_RULE },
        alignment: AlignmentType.RIGHT,
        children: [new TextRun({ text: dates, font: FONT, size: BODY_SIZE, color: META_COLOR })] }),
    ]
  );
}

// Finding block — title+context header row + bullet array
// lastBlock=true: FINDING_GAP_LAST after last bullet; false: FINDING_GAP_BETWEEN
//
// CONTEXT FIELD RULES:
// - Must be a supported company, program, project, publication, or engagement label.
// - BANNED context values — these must never appear in the rendered output:
//   "other engagement", "various engagements", "engagement", "unknown", "N/A",
//   "personal project" without a supported project name,
//   any empty or whitespace-only string
// - If context is missing or banned: STOP — do not render with a placeholder.
//   Ask resume-tailoring to supply the correct value before proceeding.
function findingBlock(title, context, buls, lastBlock) {
  const lw = Math.floor(CW * EXP_LEFT_PCT), rw = CW - lw;
  const headerRow = new Table({
    width: { size: CW, type: WidthType.DXA }, columnWidths: [lw, rw],
    borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideH: NONE, insideV: NONE },
    rows: [new TableRow({ children: [
      new TableCell({ width: { size: lw, type: WidthType.DXA }, borders: NO_BORDER,
        margins: { top:0, bottom:0, left:0, right:0 },
        children: [new Paragraph({ spacing: { before:0, after: FINDING_TITLE_AFTER, line: LINE, lineRule: LINE_RULE },
          children: [new TextRun({ text: title, font: FONT, size: BODY_SIZE, bold: true, color: BODY_COLOR })] })] }),
      new TableCell({ width: { size: rw, type: WidthType.DXA }, borders: NO_BORDER,
        margins: { top:0, bottom:0, left:0, right:0 },
        children: [new Paragraph({ spacing: { before:0, after: FINDING_TITLE_AFTER, line: LINE, lineRule: LINE_RULE },
          alignment: AlignmentType.RIGHT,
          children: [new TextRun({ text: context, font: FONT, size: FINDING_CTX_SIZE, italics: true, color: FINDING_CTX_COLOR })] })] }),
    ]})]
  });
  const lastIdx = buls.length - 1;
  const gapPts = lastBlock
    ? Math.round(FINDING_GAP_LAST / 20)
    : Math.round(FINDING_GAP_BETWEEN / 20);
  const bulletEls = buls.map((b, i) => bullet(b, i === lastIdx ? gapPts : GAP_BULLET_NONE));
  return [headerRow, ...bulletEls];
}

// Skills grid — pairs: [[label, value], ...]
function skillsGrid(pairs) {
  const colW = Math.floor(CW / 2);
  function skillCell(label, value, width) {
    return new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: NO_BORDER,
      margins: { top:0, bottom:0, left:0, right: SKILL_CELL_MARGIN_R },
      verticalAlign: VerticalAlign.TOP,
      children: [new Paragraph({
        spacing: { before:0, after: SKILL_CELL_AFTER, line: LINE, lineRule: LINE_RULE },
        children: [
          new TextRun({ text: label + ':  ', bold: true,  size: BODY_SIZE, font: FONT, color: LABEL_COLOR }),
          new TextRun({ text: value,          bold: false, size: BODY_SIZE, font: FONT, color: BODY_COLOR }),
        ]
      })]
    });
  }
  const rows = [];
  for (let i = 0; i < pairs.length; i += 2) {
    if (i + 1 >= pairs.length) {
      rows.push(new TableRow({ children: [skillCell(pairs[i][0], pairs[i][1], CW)] }));
    } else {
      rows.push(new TableRow({ children: [
        skillCell(pairs[i][0],   pairs[i][1],   colW),
        skillCell(pairs[i+1][0], pairs[i+1][1], colW),
      ]}));
    }
  }
  return new Table({
    width: { size: CW, type: WidthType.DXA },
    columnWidths: [colW, colW],
    borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideH: NONE, insideV: NONE },
    rows,
  });
}
```

---

### Bullet numbering config — declare at Document level, not per paragraph

```javascript
numbering: {
  config: [{
    reference: 'bullets',
    levels: [{
      level: 0,
      format: LevelFormat.BULLET,
      text: '\u2022',
      alignment: AlignmentType.LEFT,
      style: {
        paragraph: {
          indent: { left: BULLET_LEFT, hanging: BULLET_HANGING },
          spacing: { line: LINE, lineRule: LINE_RULE }
        }
      }
    }]
  }]
}
```

---

### Block spacing reference table

Single authoritative reference. All values match the constants block above.

| Element | `before` | `after` | Unit | Notes |
|---|---|---|---|---|
| Section header | `SEC_HDR_BEFORE` = 80 | `SEC_HDR_AFTER` = 30 | TWA | Raw TWA — not DXA, not pts |
| Header name line | 0 | `HDR_NAME_AFTER` = 80 | DXA | `line: HDR_LINE (240)` |
| Header title line | 0 | `HDR_TITLE_AFTER` = 80 | DXA | `line: HDR_LINE (240)` |
| Header contact line | 0 | `HDR_CONTACT_AFTER` = 100 | DXA | `line: HDR_LINE (240)` — NO border |
| Summary paragraph | 0 | `SUMMARY_AFTER` = 0 | DXA | Justified; next SEC_HDR_BEFORE provides gap |
| Finding title row | 0 | `FINDING_TITLE_AFTER` = 30 | DXA | Applied to both cells of header table row |
| Finding last bullet (non-final) | 0 | `FINDING_GAP_BETWEEN` = 60 | DXA | ÷20 → 3pt passed to bullet() |
| Finding last bullet (final) | 0 | `FINDING_GAP_LAST` = 80 | DXA | ÷20 → 4pt passed to bullet() |
| Category label | `CAT_LABEL_BEFORE` = 80 | `CAT_LABEL_AFTER` = 40 | DXA | Bold italic; flush left |
| Environment line | `ENV_BEFORE` = 20 | `ENV_AFTER` = 40 | DXA | Indented to `BULLET_LEFT` |
| Bullet (between consecutive) | 0 | `GAP_BULLET_NONE` = 0pt | pts | No gap within same subsection |
| Bullet (last in subsection) | 0 | `GAP_BULLET_SUBSECTION` = 2pt | pts | Before next catLabel |
| Bullet (last in role) | 0 | `GAP_BULLET_ROLE` = 3pt | pts | Before next engagement header |
| Engagement company line | 0 | `EDU_DEGREE_AFTER` = 20 | DXA | COMPANY_SIZE, bold |
| Engagement title line | 0 | 0 | DXA | BODY_SIZE, italic |
| Education degree line | 0 | `EDU_DEGREE_AFTER` = 20 | DXA | Bold |
| Education institution line | 0 | `EDU_ENTRY_AFTER` = 60 | DXA | Gap between two edu entries |
| Skills cell | 0 | `SKILL_CELL_AFTER` = 60 | DXA | Right margin: `SKILL_CELL_MARGIN_R` = 60 |
| Certifications line | 0 | `CERT_AFTER` = 0 | DXA | Single · -separated line |
| Project name line | 0 | `PROJECT_NAME_AFTER` = 40 | DXA | Bold |
| Project last bullet | 0 | `PROJECT_ENTRY_GAP` ÷20 = 3pt | pts | Between project entries |

### Hardcoded Layout Constants

**All constants, spacing values, colors, and helpers are defined in the "Typography and Whitespace (DOCX Output)" section above. That is the single source of truth.**

Do not maintain a separate constants list here. If you need any value, look it up in the constants block in that section. Do not create inline literals anywhere in the generator script.

**Tier switching:** To switch from Tier A (10pt) to Tier B (9.5pt), change exactly 7 constants: `NAME_SIZE` 30→28, `TITLE_SIZE` 20→18, `CONTACT_SIZE` 18→16, `SECTION_SIZE` 22→21, `BODY_SIZE` 20→19, `LINE` 270→240. `COMPANY_SIZE` is derived (`BODY_SIZE + 1`) and updates automatically. All spacing constants stay identical across both tiers. Verify `SECTION_SIZE` > `COMPANY_SIZE` > `BODY_SIZE` after switching.

---

## What This Template Does NOT Include

Never add unless the user explicitly requests and explains why:

- Objective or goal statement
- Photo or headshot
- Full physical address (city/state only)
- "References available upon request"
- Skill ratings, bars, or icons
- Color blocks, accent colors, logos, QR codes
- A third page

---

## Pre-Render Sanitization

Before rendering any content to DOCX, scan all bullet strings and summary text in the
incoming schema and apply these replacements:

```javascript
function sanitizeBullet(text) {
  text = text.replace(/\u2014/g, '; ');  // em dash → semicolon
  text = text.replace(/\u2013/g, '; ');  // en dash → semicolon
  text = text.replace(/ -- /g, '; ');    // double-hyphen connector: banned; replace with semicolon
  text = text.replace(/—/g, '; ');       // em dash: banned; replace with semicolon in body

  // Space-hyphen-space: ONLY replace when used as a clause connector between two words
  // (i.e., surrounded by non-hyphen word characters). Do NOT replace hyphens in
  // compound words like "source-to-sink", "post-remediation", or "auth/authz".
  // The pattern requires a word character on both sides and a space on both sides.
  // This is a safety net — content should already be correct from resume-tailoring.
  text = text.replace(/(\w) - (\w)/g, '$1; $2');

  return text;
}
```

**Critical: never pass blank or whitespace-only strings to any paragraph or cell.**
Before calling `bullet()`, `catLabel()`, `environmentLine()`, or any paragraph constructor,
check that the text is non-empty after `.trim()`. Empty strings produce phantom blank
lines that appear as unexpected vertical gaps in the rendered DOCX:

```javascript
// Guard — wrap every content string before render
function safe(text) {
  if (!text || !text.trim()) {
    console.warn('Empty string passed to renderer — skipped');
    return null;  // caller must skip null values
  }
  return sanitizeBullet(text.trim());
}

// In your rendering loops:
const cleanBullets = bullets.map(safe).filter(Boolean);
// Never call bullet('') or bullet(undefined) — filter them out before the loop
```

**Do not apply sanitizeBullet to:** company names, job titles, certification names, institution names,
or skill values — hyphens in those are intentional and must be preserved.

---

## DOCX Generation Quick Reference

Reminders for when you are writing the Node.js / docx rendering code.
Content and QA checks are in the Unified QA Checklist — not here.

| DO | DON'T |
|---|---|
| Invisible borderless `Table` for two-column rows | Tab stops — they break across renderers |
| `line: 270, lineRule: "exact"` on every paragraph (Tier A) or `line: 240` (Tier B) | Omit `lineRule` — phantom spacing breaks page count |
| `LevelFormat.BULLET` numbering config for bullets | Insert `•` as unicode character directly |
| Section header bottom-border as the divider rule | Add a separate HR paragraph |
| Contact line: plain paragraph, no border property | Any border/rule/underline on the contact line paragraph — **NEVER** |
| `BorderStyle.NONE` on all table and cell borders | Any visible border on alignment tables |
| Left col ~74% width, right col ~26% for role headers | Equal column widths for experience rows |
| `skillsGrid()` for Skills — two equal columns | Single-column paragraph list for skills |
| US Letter page size set explicitly | Default A4 from docx library |
| Cell margins all zero on alignment tables | Default cell padding pushing content out |
| Derive `CW = pageWidth − leftMargin − rightMargin` | Hardcode `CW = 9360` regardless of actual margins |
| Pass alignment as an explicit parameter to each cell function | Spread `opts` after setting `align` — a later key in the spread silently overrides it |

---

### Document assembly — canonical pattern

**The section spacing contract:** Every section's visual gap is provided entirely by two values:
- The **last element of the preceding section** carries `after` spacing (via the last bullet's `afterPt`, or `FINDING_GAP_LAST`, etc.)
- The **section header's `SEC_HDR_BEFORE`** (80 TWA) provides the top breath

These two values together produce the correct inter-section gap. **No extra paragraphs, no spacer elements, no `new Paragraph({})` anywhere between sections.** Every stray blank paragraph adds a full line of phantom space — that is the cause of large unexpected gaps.

**Correct assembly pattern:**

```javascript
const children = [];

// Header (3 paragraphs: name, title|city, contact)
children.push(...headerParagraphs);

// Summary
children.push(hdr('SUMMARY'));
children.push(summaryParagraph);  // SUMMARY_AFTER = 0; SEC_HDR_BEFORE of next section provides gap

// Configured evidence (only when candidate context includes it)
if (schema.evidence_section?.entries?.length > 0) {
  children.push(hdr(schema.evidence_section.title.toUpperCase()));
  schema.evidence_section.entries.forEach((f, i) => {
    const isLast = i === schema.evidence_section.entries.length - 1;
    // isLast=true → FINDING_GAP_LAST (4pt) after last bullet; false → FINDING_GAP_BETWEEN (3pt)
    children.push(...findingBlock(f.title, f.context, f.bullets.map(safe).filter(Boolean), isLast));
    // ← NO blank paragraph here. findingBlock's last bullet already carries the gap.
  });
}

// Experience
children.push(hdr('EXPERIENCE'));
schema.experience.forEach((role, ri) => {
  children.push(engagementHeader(role.company, role.title, role.location, role.dates));
  const bullets = role.bullets.map(safe).filter(Boolean);
  const isLastRole = ri === schema.experience.length - 1;
  bullets.forEach((b, bi) => {
    const isLastBullet = bi === bullets.length - 1;
    const afterPt = isLastBullet ? (isLastRole ? 0 : GAP_BULLET_ROLE) : GAP_BULLET_NONE;
    children.push(bullet(b, afterPt));
  });
  // ← NO blank paragraph after role bullets. Gap comes from GAP_BULLET_ROLE on last bullet.
});

// Skills, Education, Certifications, Projects — same pattern: hdr() then content, no spacers
```

**Hard rule: `new Paragraph({})` and `new Paragraph({ children: [] })` are banned everywhere in the document body.** If you feel the urge to add one for spacing, you have a spacing constant wrong — fix the constant, don't add a paragraph.

---

## Unified QA Checklist

Run this after `resume-layout` has rendered the final output. This is the single
final gate — it covers both content (owned by resume-tailoring) and format (owned
by resume-layout). Do not deliver until every item is checked.

### Factual integrity
- [ ] No fabricated experience — all bullets traceable to library or confirmed discovery
- [ ] No tools, credentials, or responsibilities added that weren't confirmed
- [ ] All employer names, dates, education, certifications match the library exactly
- [ ] **Configured evidence context is supported by its source** and is never a vague fallback.

### Content quality
- [ ] Every bullet has at least one of: metric, scope, severity, or concrete outcome
- [ ] Every bullet maps to one of the five bullet categories (or is explicitly justified)
- [ ] Summary passes both gut-check questions (senior practitioner / trust signal)
- [ ] JD's top 10 keywords appear naturally in the resume text (from Phase 1 extraction)
- [ ] **Keyword coverage audit table produced and reconciled** — every top-10 JD keyword resolves to: bolded in bullet, in skills grid only, or gap (gap must appear in Match Matrix)
- [ ] **No bold substitutions** — every bolded phrase is a JD keyword at its strongest evidence point; no tool names, outcome phrases, or generic descriptors bolded in place of an available JD keyword
- [ ] Header values equal `context.header`; no fallback contact or location was inserted.

### Language quality
- [ ] No AI vocabulary (additionally, testament, landscape, pivotal, showcase, etc.)
- [ ] **No em dashes (`—`) anywhere** — bullets, summary, headings, skills. Zero tolerance.
- [ ] **No double hyphens (`--`) anywhere** — not in dates, not in headings, not in body text. Zero tolerance.
- [ ] **No space-hyphen-space (` - `) as a clause connector** in body text — semicolon only.
- [ ] Single hyphens `-` used only in: compound words, technical terms, date ranges, heading separators.
- [ ] No -ing filler phrases tacked to bullet endings
- [ ] No copula avoidance (serves as, stands as, functions as)
- [ ] No banned activity phrases (responsible for, worked on, involved in)
- [ ] No banned corporate filler (leveraged, spearheaded, robust, streamlined, etc.)
- [ ] No sycophantic editorial anywhere
- [ ] Summary ends on scope/impact — not soft aspiration or character traits

### Visual spec compliance
- [ ] **No words running together at bold boundaries** — if rendered output shows `EnforcedAPI governance` or `cloud securitycontrols`, the `bks()` implementation is trimming TextRun slices. Fix: slice at raw `indexOf()` with no trimming. The space before the keyword stays in the pre-run; the space after stays in the post-run. Every gap is produced by `after` spacing on the preceding element plus `SEC_HDR_BEFORE` on the next section header. If a large unexpected gap appears between sections, a blank paragraph is the cause — find and remove it.
- [ ] Font tier confirmed: Tier A (10pt / LINE 270) used unless overflow forced Tier B (9.5pt / LINE 240)
- [ ] No font size outside the two permitted tiers — no inline literals, all sizes derived from constants
- [ ] LINE / BODY_SIZE ratio between 1.25 and 1.45 (Tier A: 270/20 = 13.5 ✓; Tier B: 240/19 = 12.6 ✓)
- [ ] BULLET_HANGING = BULLET_LEFT / 2 (360/180) — ratio intact
- [ ] SECTION_SIZE = TITLE_SIZE (same size, differentiated by ALL CAPS + bold + rule)
- [ ] CONTACT_SIZE = BODY_SIZE - 2 (always one step smaller than body)
- [ ] NAME_SIZE ≥ BODY_SIZE + 8 (name visually dominates header)
- [ ] Margins within bounds: L/R 720–1008 DXA; top 432–720 DXA; bottom 360–580 DXA
- [ ] Page count validated — estimate from line count, section density, and font tier (Tier A vs B); if DOCX is generated and rendered, confirm visually; pdftoppm is not available in Claude.ai

### ATS and format
- [ ] Layout template matches the one approved at Checkpoint 1
- [ ] Section order matches chosen template — no sections added or reordered ad hoc
- [ ] Configured evidence section is present only when `context.evidence.include` is
      true and uses `context.evidence.title`.
- [ ] Acronyms spelled out on first use in Skills and Education sections
- [ ] No em dashes (`—`), double hyphens (`--`), curly quotes, arrow characters, or non-standard bullet variants
- [ ] Skills rendered as two-column grid — no single-column fallback unless markdown only
- [ ] Experience header rows use invisible table — not tab stops
- [ ] `lineRule: "exact"` applied to all paragraphs in DOCX
- [ ] Page count: 2 pages max — content triage applied only if over 2 pages; never force to 1 page when content warrants 2
- [ ] If resume runs to page 2: page 2 is at least 40% filled — no awkward near-empty second page

### File and delivery
- [ ] Filename is derived from the configured candidate name by the existing generator.
- [ ] Template/variant metadata matches the content when a variant is produced.
- [ ] `_submitted` suffix appended once the file is actually sent
- [ ] DOCX is primary deliverable; markdown is for human review only

---

## Integration Contract

`resume-tailoring` and `resume-layout` are separate skills with a clean handoff.
Neither is optional. Neither duplicates the other.

| Responsibility | Owned by |
|---|---|
| Experience library, bullet writing, summary | `resume-tailoring` |
| JD research, keyword matching, humanizer | `resume-tailoring` |
| Selecting named layout template | `resume-tailoring` Phase 2 |
| Populating the output schema | `resume-tailoring` Phase 4 |
| Section order, visual structure, DOCX rendering | `resume-layout` |
| ATS formatting (characters, synonyms, file format) | `resume-layout` |
| Content triage (what to cut and in what order) | `resume-layout` — fires only when >2 pages |
| Unified QA checklist (final gate) | `resume-layout` |

Workflow sequence:
1. `resume-tailoring` Phases 0–1: library build + JD research
2. `resume-tailoring` Phase 2: select named template → **Checkpoint 1**
3. `resume-tailoring` Phase 2.5: experience discovery (optional)
4. `resume-tailoring` Phase 3: content matching → **Checkpoint 2**
5. `resume-tailoring` Phase 4: generate content, populate output schema
6. `resume-layout`: consume schema, render DOCX, apply ATS rules, name file
7. Unified QA Checklist: run once on final rendered output → deliver
8. `cover-letter` skill: if cover letter needed, call with Phase 1–3 context (north star, header block, match matrix) → PDF
9. `resume-tailoring` Phase 7: LinkedIn About section blob — always generated, no prompt needed
10. `resume-tailoring` Phase 6: library update if new experiences discovered
