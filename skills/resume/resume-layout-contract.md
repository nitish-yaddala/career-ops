---
name: resume-layout-contract
description: >
  Contract resume layout and DOCX rendering engine. Called by resume-workflow (contract
  path) at Phase 4 after resume-tailoring-contract-role generates content. Do not trigger
  directly for end-user requests — use resume-workflow as the entry point. Fully
  standalone: do not read resume-layout alongside this skill. Handles all contract
  resume types: Type 1 submission resume, Type 2 master dossier, Type 3 government
  RFP key personnel resume. If resume-workflow is unavailable, trigger this skill
  when a contract resume needs rendering and contract role-type is confirmed.
---

# Resume Layout — Contract Role

This skill is fully self-contained. Do not read `resume-layout` alongside it.
Every rule needed to render a contract resume is defined here.

Follow `candidate-context.md` before rendering. Run
`node candidate-context.mjs --json`, use `context.header`, and write only below
`context.paths.output_root.absolute`.

Contract resume layout differs from full-time layout in three structural ways:

1. **Environment line is a required rendering element** — Every engagement block has
   a dedicated plain-text italic paragraph before the bullets. It is not a bullet,
   not a label, not a section header. It has its own rendering rule defined below.

2. **Section order differs by template** — The contract-submission template puts
   Skills immediately after Summary, followed by configured evidence when enabled
   and then Experience. The contract-dossier and contract-rfp templates have their
   own fixed orders. All three are defined explicitly in this skill.

3. **ATS parsing safety is stricter** — Contract resumes transit staffing agency ATS
   databases, VMS platforms, and client systems in sequence. Every layout decision
   defaults toward parse safety. No tables in content areas. No headers/footers with
   contact info. No complex formatting.

---

## Intake Schema (from resume-tailoring-contract-role Phase 4)

Do not begin rendering until all required fields are confirmed.
If `environment_line` is missing on any engagement, stop and request it before rendering.

```
layout_template:   [contract-submission | contract-dossier | contract-rfp]
artifact_type:     [Type1 | Type2 | Type3]
channel_type:      [commercial | government-proposal | state-procurement]
company:           [exact company / agency name]
role_shorthand:    [2-3 word abbreviation]
generation_date:   [YYYY-MM-DD]
variant:           [optional]

header:
  name:            [full name]
  title:           [exact requisition title — not a standardized equivalent]
  location:        [derived from JD using Header Location Decision Tree — see Header Rules section]
  contact:         [email · phone · linkedin · github if applicable]

summary:           [10-15 impact-first bullets — rendered with sumBullet() at 10pt; NEVER prose sentences; each bullet opens with outcome/finding/delivery/scope signal in first 4 words]

experience:        [array of engagement blocks]
  each engagement:
    company:       [client name or "Confidential - Industry"]
    title:         [role title exactly as engaged]
    dates:         [Mon YYYY - Mon YYYY]
    location:      [city/state or Remote]
    environment_line: [plain-text string — rendered before bullets — REQUIRED]
    content_style: [flat | categorized]
    bullets:       [array of strings — if flat]
    categories:    [array of {label, bullets[]} — if categorized]

skills:            [array of [label, value] pairs]
education:         [array of {degree, institution, date}]
certifications:    [array of strings — omit if none]
projects:          [array of {name, bullets[]} — omit if not relevant]
evidence_section:  [{title: context.evidence.title, entries: [{title, context, bullets[]}]} — omit when context.evidence.include is false]

government_fields: [Type 3 only]
  clearance:       [level or "Ability to obtain [level]"]
  citizenship:     [yes / no]
  commitment:      [availability date and period]
  supervisors:     [array of {name, title, company, contact, engagement_dates}]
```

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
| Government Fields | Type 3 only | contract-rfp template only |

**No empty sections.** If a section has no content, omit it entirely including the header.

---

## Template Selection

Three named templates. Select based on `artifact_type` and `channel_type`.

---

### TEMPLATE: contract-submission
*Default. Commercial contract roles submitted via staffing agency or VMS pipeline.*
*Type 1 — Submission Resume. **3–6 pages. Hard target in both directions.***

```
Header
Summary           <- 10-15 impact-first bullets, 10pt, bold keywords — NEVER prose paragraph
Skills            <- IMMEDIATELY after Summary — hard rule, no exceptions
[context.evidence.title] (if included)
Experience        <- Environment line inside every engagement block
Certifications
Education
Projects (if triggered)
```

**Skills immediately after Summary — this is a hard rule.** Skills must appear as the
second section after Summary on every contract-submission resume, before configured
evidence and before Experience.

**Skills section completeness — hard rule.** Every single Must Have term from the JD must appear in the Skills grid, verbatim, exactly as written in the JD. No term may be omitted, paraphrased, or consolidated into a broader category. A Must Have term missing from Skills is a VMS scoring gap regardless of whether it appears in bullets or Environment lines. At rendering time, verify each Must Have term from Phase 1 is present in the Skills schema before writing a single line of DOCX code.

**Page limit:** 3–6 pages. Expand supported engagement depth if under 3; apply
contract content triage if over 6.

---

### TEMPLATE: contract-dossier
*Internal reference document. Never submitted directly. Type 2 — Master Contract Dossier.*
*3-6 pages. No page limit enforcement — this is a source document.*

```
Header
Summary (extended — 5-6 lines)
Experience (all engagements, full detail, Environment line per engagement)
Skills (full, no density limit)
Certifications (all including in-progress)
Education
Projects (all relevant)
```

Configured evidence: omit or embed supported proof in engagements when the source
document's purpose requires it.
Content triage does not apply to the Dossier.

---

### TEMPLATE: contract-rfp
*Government proposal / RFP. Type 3 — Key Personnel Resume.*
*Follow solicitation template exactly. This layout is a fallback only — if the
solicitation provides a mandatory form, use that form verbatim.*

```
Header (with government fields block: clearance, citizenship, commitment)
Summary
Experience (all engagements with supervisor contacts per engagement)
Education
Certifications
[Additional sections as required by solicitation]
```

**Page limit:** As stated in the solicitation. Letters of commitment are separate
and do not count toward the page limit.

---

## Visual Layout Reference

```
                    [FULL NAME]                          <- centered, bold, 14pt
           [Exact Requisition Title]  |  [City, State]  <- centered, muted, 9pt
    [email]  ·  [phone]  ·  [linkedin]                  <- centered, light, 10pt
                                                         <- NO rule under contact line

SUMMARY
────────────────────────────────────────────────────────
  • [Impact-first bullet 1 — bolded keyword]             <- 10pt, justified, bullet list
  • [Impact-first bullet 2 — bolded keyword]             <- one bold keyword per bullet max
  • [10-15 bullets total — every JD Must Have term covered verbatim]

SKILLS                                                   <- IMMEDIATELY after Summary — no exceptions
────────────────────────────────────────────────────────
[Category]:  [values]          |    [Category]:  [values]
[Category]:  [values]          |    [Category]:  [values]
[Every JD Must Have term present verbatim — zero omissions]

[CONFIGURED EVIDENCE TITLE]          <- use context.evidence.title when included
────────────────────────────────────────────────────────
[Finding Title]                      [Company / Context]
  • [What was found, how, manual discovery]
  • [Exploit consequence, what was delivered]

EXPERIENCE
────────────────────────────────────────────────────────
[Client Name or "Confidential - Industry"]      [Remote / City, State]
[Role Title - exact as engaged]                 [Mon YYYY - Mon YYYY]
Environment: [AWS (IAM, CloudTrail), Burp Suite Pro, Python, Semgrep]   <- indent: 60 DXA
  CI/CD Security and Pipeline Integration                                <- catLabel indent: 60 DXA
  • [Deliverable verb + asset + proof + outcome]                         <- bullet indent: 360 DXA
  • [Bullet 2]
  • [Bullet 3]

[Next engagement block ...]

CERTIFICATIONS
────────────────────────────────────────────────────────
[Full Name (Abbrev)] · [Full Name (Abbrev)] · [Full Name (Abbrev)]

EDUCATION
────────────────────────────────────────────────────────
[Degree, Field of Study]                  [Mon YYYY]
[Institution Name]

PROJECTS                               <- conditional
────────────────────────────────────────────────────────
[Project Name]
  • [Bullet: context -> method -> outcome]
```

---

## Header Rules

- **Alignment:** All three header lines centered (`AlignmentType.CENTER`). Body content
  below is left-aligned — the centered header creates a clean visual zone.
- **Name:** Full legal or preferred name. Title case. No credentials on the name line.
- **Role title line:** Exact requisition title character-for-character. Not the held title.
  Not a standardized equivalent. VMS systems and Boolean searches match on this exact
  string; use the exact current JD value.
- **Location:** use `context.header.location`. Do not substitute a remembered value.
  Mention relocation only when the current profile and task require it.
- **Stale location check:** compare the rendered header with candidate context before
  generating.
- **Contact line:** render `context.header.items` with `·` separators. Omit empty
  items. Never require a portfolio, phone, social URL, or location not configured.
- **NO border or rule under the contact line — EVER.** Hard rule, zero exceptions.
  The contact line paragraph must never have a `border` property. The first section
  header's bottom border is the only visual separator in the header area.
- **Spacing:** Name `after: 4pt (80 DXA)`, role title `after: 4pt (80 DXA)`,
  contact `after: 6pt (120 DXA)`. All three: `before: 0`, `line: 270`, `lineRule: 'exact'`.
- **No objective statement.** No "References available upon request." No tagline.

---

## Top-Third Rule

Hiring managers scan F-pattern — the top third of the first page determines whether
they continue. After rendering, verify:
- Summary is 10-15 impact-first bullets. Do not compress below 10 unless over 6 pages
  and all other triage is exhausted.
- Configured evidence (when included) starts no lower than line 8 and is fully visible
  without scrolling at 100% zoom.
- If configured evidence is pushed below the fold by a long summary, compress the summary
  to 10 bullets before any other triage action. The summary is the primary VMS keyword surface; findings prove.
  Never let the introduction crowd out the evidence.

---

## Visual Hierarchy Rules

### Selective bolding in bullets

Bolding rules are defined in `resume-tailoring-contract-role`. This skill renders bold
as passed in the schema. Use `bulletBold()` helper for bullets with a bold keyword phrase.

The schema passes bullets as either a plain string (no bold) or an object:
```
{ text: "full bullet text", boldKeyword: "exact phrase to bold" }
```

### Match score output
After delivering the resume, always append the Match Matrix in the format defined in
`resume-tailoring-contract-role`. This is a required deliverable — not optional.

---

## Engagement Block Rules

### Engagement header format

Two-column invisible table. Same invisible borderless table structure as experience
headers — never tab stops.

```
Row 1:  [Client Name or "Confidential - Industry"]  (bold, #111111, 9pt)
        [Remote / City, State]                        (right-aligned, #444444, 10pt)
Row 2:  [Role Title - exact as engaged]              (italic, #555555, 8pt)
        [Mon YYYY - Mon YYYY]                        (right-aligned, #444444, 10pt)
```

**Client naming:**
- Named client: use exactly as held (or publicly known name)
- Anonymized: "Confidential - [Industry]" e.g. "Confidential - Financial Services"
- Never blank — a blank client field is a parse failure and a credibility signal

### Environment line

A single plain-text line rendered immediately before the first bullet of every
engagement block. Lists tools, cloud services, and languages present in that engagement.
It is not a bullet. It is not a section header. It is not a label.

**Why it exists:** VMS systems parse resume text into structured fields. A tool named
only inside a bullet may be parsed as contextual text rather than a discrete skill.
A dedicated Environment line is an unambiguous keyword signal separate from narrative
content. It also surfaces exact tool phrases for Boolean ATS searches without stuffing
bullets.

**Rendering spec:**
```
Font:      Calibri, 10pt (BODY_SIZE = 20)
Color:     #555555 (same as job titles and dates)
Style:     Italic
Prefix:    "Environment: " rendered bold in #333333, followed by plain italic values
Alignment: LEFT — never justified (single-line paragraph)
Spacing:   before: 20 DXA (1pt), after: 20 DXA (1pt)
Indent:    left: SUBLABEL_INDENT = 60 DXA — NOT 360. Sits left of bullet indent (360 DXA) intentionally.
Border:    none
```

**Position in engagement block:**
```
expHeader(client, title, location, dates)   <- two-column table
environmentLine(env_line_text)              <- plain italic paragraph
bullet(bullets[0])                          <- first bullet
bullet(bullets[1])
bullet(bullets[last], afterPt)              <- last bullet with spacing gap
```

No blank paragraph between the role header and the Environment line.
No blank paragraph between the Environment line and the first bullet.

**ATS constraint:** The Environment line must be a plain paragraph. Never a table cell,
text box, or inside a header/footer. ATS parsers extract plain paragraph text reliably.

### Bullet rules

#### Option A — Flat bullets (default)

Use when an engagement has one cohesive work stream, or fewer than 3 distinct areas.

- **contract-submission:** 5-8 bullets per engagement. Hard min 5 for recent roles. Contract hiring
  evaluates fit and deliverables, not description density.
- **contract-dossier:** 6-8 bullets per engagement. No upper cap.
- Every bullet must reference a deliverable or a concrete outcome. Activity-only
  bullets are flagged by the sanitization pass.
- No sub-bullets.
- Bullet text: standard punctuation only — period, comma, semicolon, colon,
  parentheses, forward slash. No hyphens as clause connectors, no arrows, no pipes.
- To connect two clauses: use a semicolon, not a hyphen, not an em dash.
  Example: "Built scanner...; reduced false positive rate..." not "Built scanner... - reduced..."
- Hyphens only inside compound words or technical terms: "source-to-sink",
  "post-remediation", "C/C++", "auth/authz".

#### Option B — Category labels with grouped bullets

Use only when an engagement has 3+ clearly distinct work streams.

```
[Client Name]                                      [Remote]
[Role Title]                                       [Dates]
  Environment: [tools]
  Web & API Testing
  • Bullet 1
  • Bullet 2

  Cloud Security
  • Bullet 1
  • Bullet 2
```

- Plain bold text, no bullet character, indented to align with bullet text.
- Max 3 category labels per engagement.
- Minimum 2 bullets per category — a single bullet under a label is worse than no label.
- Labels must be scannable in under a second: `Web & API Testing`, `Cloud Security`.
- ATS-safe: plain bold paragraph, no special characters, no nested tables or lists.

**When NOT to use category labels:**
- Fewer than 3 distinct work streams
- All bullets are the same type of work
- Any category would have only 1 bullet
- Page space is tight — labels are the first thing cut in triage

**Content style decision — make this choice explicitly before writing any bullets:**

Before writing bullets for an engagement, declare the content style in a comment:
```
// [Client] — content_style: categorized | flat
// Reason: [3+ distinct streams: Web/API, Cloud, Code Review] | [single stream or <3 areas]
```

Do not leave this implicit. If you cannot name at least 3 distinct streams with 2+ bullets each, use flat. Declaring it forces the decision before bullets are written, not after they pile up.

Apply the decision independently to every employer derived from `cv.md`. Never assume a
fixed count or store employer-specific layout choices in shared rules.

---

## Pre-Render Sanitization

### Standard sanitization (run on all bullets and summary text)

```javascript
function sanitizeBullet(text) {
  text = text.replace(/\u2014/g, '; ');  // em dash (—): banned; replace with semicolon
  text = text.replace(/ -- /g, '; ');    // double-hyphen connector: banned; replace with semicolon

  // Space-hyphen-space: ONLY replace when used as a clause connector between two word characters.
  // Do NOT replace hyphens in compound words like "source-to-sink" or technical terms.
  text = text.replace(/(\w) - (\w)/g, '$1; $2');

  return text;
}
```

**Critical: never pass blank or whitespace-only strings to any paragraph or cell.**
Guard every content string before rendering — empty strings produce phantom blank lines:

```javascript
function safe(text) {
  if (!text || !text.trim()) return null;
  return sanitizeBullet(text.trim());
}
// Filter nulls before any rendering loop:
const cleanBullets = bullets.map(safe).filter(Boolean);
```

Apply to every bullet and summary sentence. Do NOT apply to company names, job titles, certification names,
institution names, or skill values — hyphens there are intentional.

### Contract sanitization (run additionally on all engagement bullets)

```javascript
function contractBulletCheck(text) {
  const deliverableVerbs = [
    'delivered', 'authored', 'built', 'produced', 'wrote', 'configured',
    'deployed', 'developed', 'generated', 'published', 'completed',
    'instrumented', 'hardened', 'profiled', 'designed', 'advised',
    'reviewed', 'identified', 'discovered', 'assessed', 'validated'
  ];

  // BANNED openers — zero tolerance; these phrases describe activity, not output
  const bannedPhrases = [
    'responsible for', 'worked on', 'participated in',
    'assisted with', 'helped with', 'supported', 'involved in',
    'worked with',          // passive tool familiarity, not a deliverable
    'familiar with',        // signals a gap, not capability
    'applied ',             // "applied NIST 800-53" → reframe as validated/delivered
    'experienced in',       // candidate description, not a deliverable
    'knowledge of',         // same
    'strong background in', // same
    'helped to',            // passive
    'was responsible',      // passive
  ];

  const lower = text.toLowerCase();

  for (const phrase of bannedPhrases) {
    if (lower.startsWith(phrase)) {
      return { pass: false, reason: `Banned opener: "${phrase}" — rewrite with deliverable verb + named output` };
    }
  }

  const hasDeliverableVerb = deliverableVerbs.some(v => lower.startsWith(v));
  if (!hasDeliverableVerb) {
    return { pass: 'warn', reason: 'No deliverable verb detected — verify this bullet names a produced output' };
  }

  return { pass: true };
}
```

Log warnings but do not block rendering. Surface all failures before delivering output.

---

## Skills Section Rules

### CONTRACT RULE — Single-column labeled groups (hard rule, overrides two-column grid)

**For contract resumes, Skills is rendered as single-column labeled category groups — NOT as a two-column grid.** This is a deliberate override from the two-column `skillsGrid()` approach. Rationale: contract hiring managers and VMS systems read Skills top-to-bottom; labeled groups with full values are easier to scan and parse than a paired grid where values may be truncated or misaligned.

**Format:**
```
Research:  Interviews, survey design, usability testing
Delivery:  Prototyping, design systems, documentation
Analysis:  SQL, experiment design, reporting
...
```

**Rendering spec — MUST use body constants, no exceptions:**
- Font: `FONT` (Calibri) — `font: FONT` declared on every TextRun
- Size: `BODY_SIZE` (20 = 10pt) — same as all body content
- Label: bold, color `#1A1A1A`
- Value: normal weight, color `BODY_COLOR` (`#111111`)
- Spacing: `before: 0, after: 60 DXA (3pt), line: LINE, lineRule: LINE_RULE`
- Alignment: LEFT
- Indent: none (flush left, no bullet character)

**Why same size as body:** Skills labels and values must be visually consistent with experience bullets. A size difference between Skills and body text signals a rendering inconsistency. Both are 10pt Calibri.

```javascript
// Skills section — single-column labeled groups
// ⚠️  RETURNS AN ARRAY — must be spread into Document children:
//   children: [...skillsSection(categories), hdr(evidenceTitle), ...]
//   NOT: children: [skillsSection(categories), ...]  ← WRONG: array-in-array
function skillsSection(categories) {
  // categories: array of [label, value] pairs
  return categories.map(([label, value]) =>
    new Paragraph({
      spacing: { before: 0, after: 60, line: LINE, lineRule: LINE_RULE },
      alignment: AlignmentType.LEFT,
      children: [
        new TextRun({ text: label + ':  ', font: FONT, size: BODY_SIZE, bold: true, color: NAME_COLOR }),
        new TextRun({ text: value,         font: FONT, size: BODY_SIZE, bold: false, color: BODY_COLOR }),
      ]
    })
  );
}
```

**Category priority order:** rank categories by JD Must Have weight, then by strength
of supporting Experience evidence.

Security-specific categories and vocabulary are a conditional preset. Use them only
when the JD/profile/evidence indicates security. Other professions use their own exact
skills, methods, platforms, and qualifications.

**ATS safety for Skills:**
- Plain paragraphs — no table, no text box.
- Spell out acronyms on first use: `Amazon Web Services (AWS)`.
- No icons, bars, or ratings.
- Every Must Have JD term must appear verbatim in at least one category value.

### Contract: controlled density rule

Every tool or technology listed in Skills must also appear in at least one bullet or
Environment line in the Experience section. If a skill term appears in Skills but nowhere
in Experience, flag it in the QA output. Do not remove — flag for user review.

---

## Education Block Rules

```
[Degree, Field of Study]                  [Mon YYYY]   <- right-aligned, muted
[Institution Name]                                      <- muted
```

- Degree: `Master of Science`, `Bachelor of Technology` — no abbreviations.
- Dates: graduation month/year only.
- GPA: only if 3.5+ and role context makes it relevant. Omit otherwise.
- Coursework: omit unless entry-level and courses fill an experience gap.

**DOCX rendering:** Use `educationBlock(degree, institution, date, isLast)` helper — mandatory. Never write freehand education paragraphs. Font, size, color, and two-column alignment are enforced inside the helper using `BODY_SIZE`, `META_COLOR`, `BODY_COLOR`, `LINE`, `LINE_RULE`. Freehand paragraphs bypass these constants and produce inconsistency.

---

## Certifications Block Rules

- When 3+ certifications exist, render all on a single line separated by `·` (U+00B7). Format: `OSCP · PNPT · CC`. Expand to full name only if page space allows.
- In-progress: append `(In Progress)` after the cert name.
- Omit entirely if no certifications exist.
- **contract-submission:** Certifications that exactly match JD-named requirements appear first, regardless of date order.
- **contract-rfp:** Follow solicitation format exactly — full name, issuer, and year as required.
- Separator ` — ` is acceptable within a cert name string (e.g. full name dash abbreviation) — the em dash ban applies only to bullets, summary, and running sentence text.

**DOCX rendering:** Use `certLine(certs)` helper — mandatory. Pass an array of pre-formatted strings. The helper renders them as a single left-aligned paragraph at `BODY_SIZE` (`BODY_COLOR`), separated by `·`, with `after: CERT_AFTER` spacing. Never write a freehand certifications paragraph.

---

## Projects Block Rules

- Only include if directly relevant to the JD's technical scope.
- Project name: bold standalone line, no date or company.
- 1-3 bullets per project. Format: context → method → outcome.
- First cut in content triage.

**DOCX rendering:** Use `projectBlock(name, bullets_arr, isLast)` helper — mandatory. Font, size, bold, and spacing are enforced inside the helper. Never write freehand project paragraphs.

---

## Government Fields Block (contract-rfp only)

Rendered immediately after the header, before Summary. Not a section header.
Structured fields only — no narrative prose.

```
CLEARANCE:    [Level] (or "Ability to obtain [Level]")
CITIZENSHIP:  [Yes / No]
AVAILABILITY: [Date] — [Commitment period]
```

Supervisor contacts are rendered per engagement within the Experience block,
not as a separate section. Each engagement adds a Supervisor row after the date line:

```
Row 3:  Supervisor: [Name, Title, Company]   [Phone / Email]
```

Rendered as a third row in the two-column table. Same styling as Row 2:
italic, #555555. Contact info right-aligned.

---

## Content Triage (Page Length Management)

Applies only to contract-submission (Type 1). Dossier and RFP have no triage.
Cut in this exact priority order. Never skip a tier.

```
Tier 1 — Cut first (no signal loss):
  • Compress summary to 10 bullets (never below 10)
  • Collapse experience category labels (Option B -> Option A)
  • Education: degree + institution + date only — no coursework, no GPA

Tier 2 — Cut next (low-signal content):
  • Projects section entirely
  • Individual project entries (least JD-relevant first)
  • Oldest engagement: compress to Environment line + 2 bullets
  • Configured evidence: compress by affinity and remove the weakest duplicate proof
    only when page pressure requires it

Tier 3 — Trim bullets (reduce, not eliminate):
  • Recent engagement: protect minimum 3 bullets
  • Mid engagement: reduce to 2 bullets
  • Oldest engagement: Environment line only if bullets must go

Tier 4 — Last resort only:
  • Remove one certification (never one named in the JD)
  • Remove the lowest-value Skills category that is not required by the JD
```

**Never:** Remove Education. Never remove Summary. Never remove any Environment line —
even when trimming bullets to zero, the Environment line stays. It is a VMS keyword
surface and must survive all triage levels.

**Page enforcement:** 3–6 pages. Expand supported engagement depth if under 3; apply
the contract triage order if over 6.

---

## ATS Hardening Rules

### Section header synonyms

| Primary label | Acceptable ATS synonyms |
|---|---|
| `EXPERIENCE` | `WORK EXPERIENCE`, `PROFESSIONAL EXPERIENCE`, `EMPLOYMENT` |
| `SKILLS` | `TECHNICAL SKILLS`, `CORE COMPETENCIES` |
| `EDUCATION` | `ACADEMIC BACKGROUND` |
| `CERTIFICATIONS` | `LICENSES & CERTIFICATIONS`, `CREDENTIALS` |
| `PROJECTS` | `KEY PROJECTS`, `SELECTED PROJECTS` |
| `SUMMARY` | `PROFESSIONAL SUMMARY`, `PROFILE` |

Default: always use the primary label. For contract-rfp: use whatever section labels
the solicitation requires — override standard labels if the template demands it.

### Banned characters (ATS corruption risk)

| Character | Risk | Replace with |
|---|---|---|
| Em dash `—` | High — often parsed as garbage | Semicolon `;` |
| Curly quotes `" "` | Medium — encoding corruption | Straight quotes `"` or omit |
| Arrows `→` `►` | High — stripped or garbled | Plain text: `to` |
| Bullet variants `▪ ▸ ◆` | High — not parsed as list items | Standard `•` only |
| Ampersand `&` in section headers | Medium — some parsers miss it | Write out `and` in headers only |

**Exception:** Em dashes in company names or credential titles are acceptable since
they are proper nouns. Avoid in bullets, summary, and skill values.

### Acronym rules

- Spell out high-value acronyms on first use in Skills and Education.
- In experience bullets: spell out only if a non-technical recruiter would search the full term.
- Mirror the JD's exact evidence-backed keyword phrasing.
- Never sacrifice bullet readability for ATS keyword density.

### Contract ATS — additional rules

**Single-column content only.** Contract resumes transit the submitter's ATS, the
staffing agency database, and the client VMS in sequence. Each is a parse failure
opportunity. Rules:
- No tables in Experience bullet or Environment content areas — these are plain paragraphs.
- No text boxes anywhere in the document.
- No headers or footers containing any visible content — contact info must be in
  the document body as plain paragraphs.
- Skills grid uses invisible borderless table — this is ATS-safe because cells are
  read sequentially. This is the only table permitted in content sections.

**File size:** Keep under 2MB. No embedded images. No high-resolution logos.
No background graphics.

**File format:** `.docx` only for commercial contract submissions. Never `.pages`,
`.odt`, or Google Docs export. For government RFP: follow the solicitation's required
format — commonly `.docx` or `.pdf`.

---

## Output File Naming

Use the filename produced by the existing generator from the configured candidate name.
Do not embed a candidate name, company, role, local path, or private identifier in this
shared rule file.
---

## Typography and Whitespace (Markdown / Plain Text)

- Section headers: ALL CAPS, followed by `────` rule (~56 chars) on the next line.
- Skills: `Label:  Value` pairs approximated side-by-side; single column fallback if width limited.
- Bullets: `•`, two-space indent.
- Environment line: `  Environment: [tools]` — indented to align with bullets, no bullet character.
- Role headers: client/title left, location/date right (spaces to approximate).
- One blank line between engagement blocks. No double blank lines elsewhere.
- No bold or asterisks inside bullet text or summary.

---

## Typography and Whitespace (DOCX Output)

### Use the repository document generators

Do not write rendering code from scratch and do not install tools during generation.
Pass the role directory to `generate-html-pdf.mjs` and
`generate-resume-docx.mjs` according to candidate artifact toggles. The maintained
reference implementation is `skills/resume/render-contract.js`; it contains no
candidate fallback data and is not a second policy source.

### Fonts and sizes

Font: **Calibri** throughout. Sizes in pt (docx `size` field = pt × 2).
**These values are locked. Every font size must come from the constants block. No inline literals. No inline arithmetic.**

| Element | pt | Constant | docx size | Weight | Color constant | Alignment |
|---|---|---|---|---|---|---|
| Name | 14pt | `NAME_SIZE` | 28 | Bold | `NAME_COLOR` | CENTER |
| Role title / city line | 9pt | `TITLE_SIZE` | 18 | Normal | `TITLE_COLOR` | CENTER |
| Contact line | 10pt | `BODY_SIZE` | 20 | Normal | `CONTACT_COLOR` | CENTER — NO border |
| Section header | 10pt | `SECTION_SIZE` | 20 | Bold, ALL CAPS | `SECTION_COLOR` | LEFT |
| Company / client name | 10pt | `COMPANY_SIZE` | 20 | Bold | `COMPANY_COLOR` | LEFT |
| Job title / institution | 10pt | `BODY_SIZE` | 20 | Normal, Italic | `META_COLOR` | LEFT |
| Location / date | 10pt | `BODY_SIZE` | 20 | Normal | `META_COLOR` | RIGHT (in table cell) |
| Body / bullets | 10pt | `BODY_SIZE` | 20 | Normal | `BODY_COLOR` | JUSTIFIED |
| Bold impact clause | 10pt | `BODY_SIZE` | 20 | Bold | `BODY_COLOR` | JUSTIFIED (inline) |
| Summary bullets | 10pt | `BODY_SIZE` | 20 | Normal/Bold | `BODY_COLOR` | JUSTIFIED — sumBullet() only |
| Environment line prefix | 10pt | `BODY_SIZE` | 20 | Bold | `LABEL_COLOR` | LEFT |
| Environment line values | 10pt | `BODY_SIZE` | 20 | Italic | `ENV_COLOR` | LEFT |
| Skill category label | 10pt | `BODY_SIZE` | 20 | Bold | `'#1A1A1A'` | LEFT |
| Experience category label (Option B) | 10pt | `BODY_SIZE` | 20 | Bold, Italic | `LABEL_COLOR` | LEFT |
| Finding title | 10pt | `BODY_SIZE` | 20 | Bold | `BODY_COLOR` | LEFT |
| Finding context (right cell) | 10pt | `BODY_SIZE` | 20 | Normal, Italic | `'555555'` | RIGHT (in table cell) |

**HARD RULE — header paragraphs:** Name, role title, and contact line must be rendered using the `documentHeader()` helper — never written as freehand paragraphs. This is the only place `NAME_SIZE`, `TITLE_SIZE`, and `CONTACT_SIZE` are allowed to appear in rendering code. Writing header paragraphs inline bypasses the constants and is how font inconsistency re-enters the document.

### Page setup

- US Letter (8.5" × 11") — always set explicitly; docx library defaults to A4.
- Margins: **top 580, right 864, bottom 432, left 864 DXA** (approx 0.40" T, 0.60" L/R, 0.30" B).
- These are proven values from LibreOffice PDF rendering. Do not substitute "standard" 1" margins.
- `CW = 12240 - 864 - 864 = 10512 DXA` — always derive from actual margins; never hardcode 9360.
- Target: **3–6 pages** (contract-submission). Hard target in both directions.

> **LibreOffice rendering delta:** LibreOffice adds ~15-20pt of internal padding per page
> that is not in the DOCX spec. Margins that look correct in Word will overflow to page 2
> in LibreOffice PDF export. Validate page count visually after rendering — pdftoppm is not
> available in Claude.ai. If overflow is suspected, tighten line spacing or apply content triage.

### Line spacing

Every paragraph: `line: 270, lineRule: "exact"` — **LOCKED at 270 for contract-submission. Do not change.**
- `lineRule: "exact"` is mandatory on every single paragraph; omitting it causes LibreOffice to add phantom spacing that breaks page count and ruins layout.
- 270 is the production-validated value for the 3-6 page contract target. Do not
  reduce it without a full render and visual verification cycle.
- If content genuinely overflows 6 pages at 270, apply Content Triage first.

### Text alignment

- **Summary and bullets:** `AlignmentType.JUSTIFIED`
- **Headers, role titles, skill labels, certifications, Environment line:** `AlignmentType.LEFT`
- **Date/location right cells in tables:** `AlignmentType.RIGHT`
- Never apply justified alignment to single-line paragraphs.

### Section headers

- Bold, ALL CAPS.
- Bottom border as divider: `BorderStyle.SINGLE, size: 6, color: 'C2541A', space: 1`.
- `spacing.before: 44 TWA`, `spacing.after: 12 TWA` — raw TWA values passed directly
  to docx, not points. Tight gap, no wasted space between header and first content.
- No separate HR paragraph — the border on the header paragraph is the rule.
- No `characterSpacing`.

### Two-column alignment (engagement headers, education)

- Always invisible borderless Table — never tab stops.
- All table and cell borders: `BorderStyle.NONE`.
- Left cell: `AlignmentType.LEFT`. Right cell: `AlignmentType.RIGHT`.
- Cell margins: all zero.
- Left column ~74% width, right column ~26%.
- Two table instances per engagement: one for client/location row, one for title/date row.

**CRITICAL — `CW` must match actual page margins:**
```javascript
const CW = 12240 - 864 - 864;   // = 10512 — canonical margins
// Never hardcode CW = 9360. Always derive from whatever margins are set.
```

---

## Hardcoded Layout Constants

Every font size and spacing value used anywhere must come from this block.
No inline literals. **These values are production-validated from LibreOffice PDF rendering — do not change without a rebuild + visual verification cycle.**

```javascript
// Page & margin
const PAGE_W   = 12240;  // 8.5in in DXA (US Letter)
const PAGE_H   = 15840;  // 11in in DXA
const MARGIN   = 864;    // 0.6in left/right — PROVEN LibreOffice value, do not change
const MARGIN_T = 580;    // top margin DXA (~0.40in) — PROVEN
const MARGIN_B = 432;    // bottom margin DXA (~0.30in) — PROVEN
const CW       = PAGE_W - MARGIN * 2;  // 10512 DXA — always derive, never hardcode

// Font
const FONT              = 'Calibri';
const NAME_SIZE         = 28;   // 14pt — header name — LOCKED
const TITLE_SIZE        = 18;   // 9pt  — role title | city line — LOCKED
const BODY_SIZE         = 20;   // 10pt — ALL body content: bullets, summary, skills, env lines,
                                 //        catLabels, certs, education, findings, contact line — LOCKED
                                 //        HARD RULE: every TextRun in the document body uses BODY_SIZE.
                                 //        No section renders at a different size than any other section.
const SUM_SIZE          = BODY_SIZE;  // alias — sumBullet() uses BODY_SIZE; no separate size for summary
const CONTACT_SIZE      = BODY_SIZE;  // contact line — same as body
const SECTION_SIZE      = BODY_SIZE;  // section headers — same as body (bold + ALL CAPS for visual hierarchy)
const COMPANY_SIZE      = BODY_SIZE;  // client/company name — same as body (bold for hierarchy)
const FINDING_CTX_SIZE  = BODY_SIZE;  // finding context right cell — same as body
// No inline arithmetic anywhere in rendering code — use named constants above.
// No literal size values (16, 18, 20, 15) anywhere — only the named constants above.

// Accent color
const ACCENT_COLOR        = '#C2541A';  // section header rules only
const ACCENT_COLOR_NODASH =  'C2541A'; // no # — used for docx border color fields

// Colors — LOCKED
const NAME_COLOR    = '#1A1A1A';             // header name
const TITLE_COLOR   = '#555555';             // role title | city line
const CONTACT_COLOR = '#777777';             // contact line
const SECTION_COLOR = '#131A22';             // section headers
const BODY_COLOR    = '#111111';             // all body text and bullets
const LABEL_COLOR   = '#333333';             // experience category labels (Option B) + env line prefix
const META_COLOR    = '#444444';             // job titles, dates, locations
const RULE_COLOR    = ACCENT_COLOR_NODASH;   // section header bottom border
const COMPANY_COLOR = '#111111';             // company/client names
const ENV_COLOR     = '#555555';             // Environment line values

// Two-column split ratios — LOCKED
const EXP_LEFT_PCT  = 0.74;  // client/title column
const EXP_RIGHT_PCT = 0.26;  // location/dates column

// Line spacing — PRODUCTION VALIDATED
const LINE      = 270;      // LOCKED at 270 — validated for 3-4 page contract resume in LibreOffice
const LINE_RULE = 'exact';  // MANDATORY — omitting lineRule adds phantom spacing that breaks page count

// Bullet indent — LOCKED
const BULLET_LEFT    = 360;  // DXA — bullets sit at 360
const BULLET_HANGING = 180;  // DXA

// Environment line and category label indent — LOCKED
const SUBLABEL_INDENT = 60;  // DXA — Environment lines and catLabels sit at 60 DXA (near-flush left)
                              // This is intentionally LEFT of BULLET_LEFT (360) to create
                              // clear visual hierarchy: section header → env/subheading → bullets

// Header block spacing (spacing.after in DXA — spacing.before always 0)
const HDR_NAME_AFTER    =  80;   // 4pt — LOCKED
const HDR_TITLE_AFTER   =  80;   // 4pt — LOCKED
const HDR_CONTACT_AFTER = 120;   // 6pt — LOCKED — NO border on this paragraph ever

// Section content spacing
const SUMMARY_AFTER =  120;  // 6pt in DXA — gap after last summary bullet before Skills
const CERT_AFTER    =  160;  // 8pt in DXA — gap after certifications line before next section

// Section header spacing (raw TWA — NOT points, NOT DXA)
const SEC_HDR_BEFORE = 44;   // ~2.2pt TWA — LOCKED
const SEC_HDR_AFTER  = 12;   // ~0.6pt TWA — LOCKED
```

**HARD RULES — never override without explicit user instruction and rebuild verification:**
- `LINE = 270` — do not reduce below 240 without page overflow testing
- `BODY_SIZE = 20` — **ALL body content is 10pt. No exceptions. Summary,
  Experience, Skills, Education, Certifications, configured evidence, Projects,
  Environment lines, and category labels use `BODY_SIZE`.**
- `SUM_SIZE = BODY_SIZE` — alias only; sumBullet() uses `BODY_SIZE`; no separate size for summary
- `SUBLABEL_INDENT = 60` — Environment lines and catLabels always at 60 DXA (left of bullets)
- `BULLET_LEFT = 360` — bullet indent never changes
- `MARGIN = 864` — LibreOffice-proven; tighter margins cause overflow, wider margins waste space
- `LINE_RULE = 'exact'` — mandatory on every paragraph; phantom spacing will break page count without it
- `documentHeader()` — **mandatory for all three header lines**; never write name/title/contact as freehand paragraphs
- `educationBlock()` — **mandatory for every education entry**; never write freehand education paragraphs
- `certLine()` — **mandatory for certifications**; never write a freehand certifications paragraph
- `projectBlock()` — **mandatory for every project entry**; never write freehand project paragraphs
- **No inline size literals anywhere** — no `16`, `18`, `20`, `15` in rendering code; only named constants

---

## ⚠️ RENDERING FAILURE PREVENTION — READ BEFORE WRITING ANY CODE

**This section exists because the same font-size inconsistency bug has recurred across multiple rendering sessions. Do not skip. Copy the numbering config verbatim before writing a single line of Document assembly.**

### The design rule — one size for all body content

**`BODY_SIZE = 20` (10pt) applies to every body element in the document without exception:**
Summary bullets, Experience bullets, Skills, Education, Certifications, configured
evidence, Projects, Environment lines, and category labels are all 10pt.

**There is no separate `SUM_SIZE` that differs from `BODY_SIZE`.** `SUM_SIZE` is declared as an alias (`const SUM_SIZE = BODY_SIZE`) purely for backward compatibility with helper function signatures. It resolves to 20 = 10pt, same as everything else.

### The recurring failure

**Symptom:** Summary bullets or any section renders at a different size than the rest of the document.

**Root cause:** A stale or improvised `BODY_SIZE = 16` (8pt) constant is used for body content while `SUM_SIZE = 20` (10pt) is used for summary — creating two tiers. The fix is a single `BODY_SIZE = 20` for everything.

**Secondary cause:** Only one numbering reference (`'bullets'`) is declared in `numbering.config`. `sumBullet()` calls `reference: 'sumBullets'` which is never registered — the docx library silently falls back to document default, causing size bleed.

### The fix — copy this numbering config verbatim into every rendering script

**MANDATORY: Declare BOTH `'bullets'` AND `'sumBullets'` in the config array. Both must use `BODY_SIZE` (20 = 10pt). Never declare only one. Never use a different size in sumBullets.**

```javascript
// ── NUMBERING CONFIG — COPY VERBATIM — DO NOT IMPROVISE ──────────────────────
// TWO configs required: 'bullets' and 'sumBullets'. Both use BODY_SIZE (20 = 10pt).
// Missing 'sumBullets' causes silent fallback to document default — size bleed.
// Using BODY_SIZE=16 in either config causes section-vs-section size mismatch.
numbering: {
  config: [
    // Body bullets — 10pt (BODY_SIZE = 20) — Experience, evidence, Projects
    {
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
          },
          run: { font: FONT, size: BODY_SIZE, color: BODY_COLOR }
          //              ^^^^^^^^^ 20 = 10pt — ALL bullets
        }
      }]
    },
    // Summary bullets — 10pt (SUM_SIZE = BODY_SIZE = 20) — SUMMARY SECTION
    // SUM_SIZE is an alias for BODY_SIZE — same size, no distinction.
    {
      reference: 'sumBullets',
      levels: [{
        level: 0,
        format: LevelFormat.BULLET,
        text: '\u2022',
        alignment: AlignmentType.LEFT,
        style: {
          paragraph: {
            indent: { left: BULLET_LEFT, hanging: BULLET_HANGING },
            spacing: { line: LINE, lineRule: LINE_RULE }
          },
          run: { font: FONT, size: SUM_SIZE, color: BODY_COLOR }
          //              ^^^^^^^^^ SUM_SIZE = BODY_SIZE = 20 = 10pt
        }
      }]
    }
  ]
}
```

### Pre-code checklist (run before writing Document assembly)

Before writing any Document or Paragraph code, confirm:

```
FONT SIZE LOCK — CONFIRM BEFORE WRITING CODE
• BODY_SIZE = 20 (10pt) — ALL body content, no exceptions
• SUM_SIZE  = BODY_SIZE = 20 (10pt) — alias only, same value
• numbering.config declares BOTH 'bullets' AND 'sumBullets'
• Both numbering configs use size: BODY_SIZE (20) — NOT 16, NOT 18
• sumBullet() references: 'sumBullets' ← verify; NOT 'bullets'
• bullet() / bks() reference: 'bullets'
• No inline size literal (16, 18, 15) anywhere in rendering code
```

**Do not proceed to Document assembly until this block is printed.**

---

## Block Spacing — Confirmed Values

| Element | `spacing.before` | `spacing.after` | Notes |
|---|---|---|---|
| Section header | 44 TWA | 12 TWA | Raw TWA to docx. Bottom border: SINGLE, size 6, color RULE_COLOR, space 1 |
| Summary bullet (between bullets) | 0 | 0 | 10pt (BODY_SIZE=20), justified, bullet list; no gap between consecutive summary bullets |
| Summary bullet (last) | 0 | 6pt (120 DXA) | Gap after summary section before Skills |
| Engagement header client line | 0 | 1pt (20 DXA) | Bold, `COMPANY_SIZE` (18=9pt) |
| Engagement header title line | 0 | 0 | Italic, `BODY_SIZE` (20=10pt) |
| Environment line | 1pt (20 DXA) | 1pt (20 DXA) | Bold prefix + italic values; **left indent: SUBLABEL_INDENT = 60 DXA** |
| Category label (italic bold) | 5pt (100 DXA) | 2pt (40 DXA) | **left indent: SUBLABEL_INDENT = 60 DXA** — sits LEFT of bullet indent (360) |
| Bullet (standard, between bullets) | 0 | 0 | No gap between consecutive bullets |
| Bullet (last in subsection) | 0 | 2pt (40 DXA) | Gap before next label or engagement block |
| Notable Finding title row | 0 | 1pt (20 DXA) | Header row before finding bullets |
| Notable Finding last bullet (between findings) | 0 | 1pt (20 DXA) | Gap between finding blocks |
| Notable Finding last bullet (last finding) | 0 | 2pt (40 DXA) | Gap before Experience header |
| Skill cell | 0 | 3pt (60 DXA) | Two-column grid, right margin 60 DXA |
| Education degree line | 0 | 1pt (20 DXA) | Bold |
| Education institution line | 0 | 3pt (60 DXA) | Gap between education entries |
| Certifications line | 0 | 8pt (160 DXA) | Single · separated line |
| Project name line | 0 | 4pt (80 DXA) | Bold |
| Project last bullet | 0 | 3pt (60 DXA) | |

**Key principles:**
- No gap paragraph between engagement title row and Environment line.
- No gap paragraph between Environment line and first bullet.
- Environment lines and catLabels always at `SUBLABEL_INDENT = 60 DXA` — always left of `BULLET_LEFT = 360 DXA`.
- Summary is ALWAYS a bullet list at 10pt. Never a prose paragraph. Never justified prose. `sumBullet()` helper required.

---

## PRE-RENDER EM DASH AUDIT — MANDATORY BLOCKING STEP

**Run this before writing a single line of DOCX rendering code. Do not skip.**

This is the cause of em dashes surviving into the final PDF: the tailoring skill writes bullets and summary text with em dashes (`—`) in its schema output, and the rendering script's `sanitizeBullet()` is only called if the script author explicitly calls it on every string. The audit below closes that gap.

### Step 1 — Scan the schema

Before writing the DOCX script, scan every string in the intake schema:
- All summary bullets
- All experience bullets (flat and categorized)
- All configured evidence bullets
- All environment line text
- All project bullets
- All skill values (check for clause-connector em dashes, not compound-word hyphens)

For each string containing `—`, replace it now in the schema before it reaches any helper function:

| Pattern | Replace with |
|---|---|
| `—` (em dash, any position) | `; ` (semicolon + space) — unless inside a proper noun or credential title |
| ` -- ` (double hyphen connector) | `; ` |
| ` - ` (space-hyphen-space, clause connector between words) | `; ` |

**Exception:** Em dashes inside company names, certification titles, or institution names are proper nouns — do not replace.

### Step 2 — Verify before writing code

After cleaning the schema, confirm:
```
EM DASH AUDIT — PASS
• Summary bullets: 0 em dashes found
• Experience bullets: 0 em dashes found
• Configured evidence bullets: 0 em dashes found
• Environment lines: 0 em dashes found
• All replacements: [list any replacements made, or "none"]
```

Do not write the DOCX script until this confirmation block is printed. If any em dash is found and not replaced, halt and fix before proceeding.

### Step 3 — Runtime guard in sanitizeBullet()

The `sanitizeBullet()` function (defined below in Utility Helpers) is the last-line defense. It must be called on **every string** passed to `txt()`, `bullet()`, `bks()`, `bulletBold()`, and `sumBullet()`. Apply it at the call site, not inside the helper, so it catches strings that arrive from any path.

```javascript
// Call pattern — REQUIRED on every bullet/summary string:
const cleanedText = sanitizeBullet(rawText);
bullet(cleanedText);           // ✓ correct
bks(cleanedText, keyword);     // ✓ correct
sumBullet(cleanedText, kws);   // ✓ correct

// NOT acceptable:
bullet(rawText);               // ✗ skips sanitization
```

---

## Utility Helpers (DOCX)

Copy these verbatim into every rendering script.

```javascript
// Border suppression
const NONE      = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDER = { top: NONE, bottom: NONE, left: NONE, right: NONE };

// Spacing shorthand
function sp(before, after, line) {
  return { spacing: { before: before||0, after: after||0, line: line||LINE, lineRule: LINE_RULE } };
}

// TextRun shorthand — ALWAYS declares font: FONT and derives size from BODY_SIZE.
// HARD RULE: never omit font: FONT from any TextRun anywhere in the document.
// Missing font declaration causes renderer fallback to Times New Roman / Cambria.
// HARD RULE: size is always BODY_SIZE (20 = 10pt) — no other size for body content.
function txt(text, opts) {
  return new TextRun(Object.assign({ text, font: FONT, size: BODY_SIZE, color: BODY_COLOR }, opts||{}));
}

// SUMMARY BULLET — 10pt (= BODY_SIZE), impact-first, with optional bold keywords
// CONTRACT HARD RULE: summary is ALWAYS rendered with this function, never as a prose paragraph.
// SUM_SIZE = BODY_SIZE = 20 = 10pt — same size as all body content. No separate size tier.
// One bold keyword per bullet max. Impact-first: outcome/finding/delivery in first 4 words.
// GUARD: throws if text still contains an em dash — means pre-render audit was skipped.
function sumBullet(text, keywords, afterDxa) {
  if (text.includes('\u2014')) throw new Error('sumBullet: em dash in text — run pre-render audit first: ' + text.slice(0, 60));
  afterDxa = afterDxa || 0;
  const kws = keywords ? (Array.isArray(keywords) ? keywords : [keywords]) : [];
  if (kws.length === 0) {
    return new Paragraph({
      numbering: { reference: 'sumBullets', level: 0 },
      spacing: { before: 0, after: afterDxa, line: LINE, lineRule: LINE_RULE },
      alignment: AlignmentType.JUSTIFIED,
      children: [new TextRun({ text, font: FONT, size: SUM_SIZE, color: BODY_COLOR })]
    });
  }
  const matches = [];
  for (const kw of kws) {
    const idx = text.indexOf(kw);
    if (idx !== -1) matches.push({ idx, kw });
  }
  matches.sort((a, b) => a.idx - b.idx);
  const runs = [];
  let cursor = 0;
  for (const { idx, kw } of matches) {
    if (idx > cursor) runs.push(new TextRun({ text: text.slice(cursor, idx), font: FONT, size: SUM_SIZE, color: BODY_COLOR }));
    runs.push(new TextRun({ text: kw, font: FONT, size: SUM_SIZE, bold: true, color: BODY_COLOR }));
    cursor = idx + kw.length;
  }
  if (cursor < text.length) runs.push(new TextRun({ text: text.slice(cursor), font: FONT, size: SUM_SIZE, color: BODY_COLOR }));
  return new Paragraph({
    numbering: { reference: 'sumBullets', level: 0 },
    spacing: { before: 0, after: afterDxa, line: LINE, lineRule: LINE_RULE },
    alignment: AlignmentType.JUSTIFIED,
    children: runs
  });
}

// Section header paragraph
function hdr(text) {
  return new Paragraph({
    spacing: { before: SEC_HDR_BEFORE, after: SEC_HDR_AFTER, line: LINE, lineRule: LINE_RULE },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: RULE_COLOR, space: 1 } },
    children: [new TextRun({ text: text.toUpperCase(), font: FONT, size: SECTION_SIZE, bold: true, color: SECTION_COLOR })]
  });
}

// Document header — name / role title / contact line
// HARD RULE: use this function for ALL three header lines. Never write freehand header paragraphs.
// NAME_SIZE (28=14pt), TITLE_SIZE (18=9pt), CONTACT_SIZE (BODY_SIZE=10pt) are enforced here and ONLY here.
// NO border on contact paragraph — ever. HDR_CONTACT_AFTER spacing is the only separator.
//
// ⚠️  RETURNS AN ARRAY — must be spread into Document children:
//   children: [...documentHeader(name, title, contact), hdr('SUMMARY'), ...]
//   NOT: children: [documentHeader(name, title, contact), hdr('SUMMARY'), ...]  ← WRONG: array-in-array
function documentHeader(name, roleTitle, contactLine) {
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: HDR_NAME_AFTER, line: LINE, lineRule: LINE_RULE },
      children: [new TextRun({ text: name, font: FONT, size: NAME_SIZE, bold: true, color: NAME_COLOR })]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: HDR_TITLE_AFTER, line: LINE, lineRule: LINE_RULE },
      children: [new TextRun({ text: roleTitle, font: FONT, size: TITLE_SIZE, color: TITLE_COLOR })]
    }),
    // CRITICAL: NO border property on this paragraph. Ever. HDR_CONTACT_AFTER is the only gap.
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: HDR_CONTACT_AFTER, line: LINE, lineRule: LINE_RULE },
      children: [new TextRun({ text: contactLine, font: FONT, size: CONTACT_SIZE, color: CONTACT_COLOR })]
    }),
  ];
}

// Bullet paragraph — plain, no bold
function bullet(text, afterPt) {
  afterPt = afterPt || 0;
  return new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    spacing: { before: 0, after: afterPt * 20, line: LINE, lineRule: LINE_RULE },
    alignment: AlignmentType.JUSTIFIED,
    children: [txt(text)]
  });
}

// Bullet with bolded keyword phrase(s) — accepts single string or array
// CRITICAL: slice at raw indexOf() position with NO trimming of surrounding runs.
// The space before/after the keyword lives in the pre/post run — never strip it.
// Wrong: pre="Enforced" bold="API governance" post="controls" → "EnforcedAPI governancecontrols"
// Right: pre="Enforced " bold="API governance" post=" controls" → correct spacing
function bks(text, keywords, afterPt) {
  afterPt = afterPt || 0;
  const kws = Array.isArray(keywords) ? keywords : [keywords];

  const matches = [];
  for (const kw of kws) {
    const idx = text.indexOf(kw);
    if (idx !== -1) matches.push({ idx, kw });
  }
  matches.sort((a, b) => a.idx - b.idx);

  if (matches.length === 0) return bullet(text, afterPt);

  const children = [];
  let cursor = 0;
  for (const { idx, kw } of matches) {
    if (idx > cursor) children.push(txt(text.slice(cursor, idx)));
    children.push(txt(kw, { bold: true }));
    cursor = idx + kw.length;
  }
  if (cursor < text.length) children.push(txt(text.slice(cursor)));

  return new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    spacing: { before: 0, after: afterPt * 20, line: LINE, lineRule: LINE_RULE },
    alignment: AlignmentType.JUSTIFIED,
    children
  });
}
// Alias — bulletBold kept for backward compat; delegates to bks()
const bulletBold = (text, keyword, afterPt) => bks(text, keyword, afterPt);

// Category label (italic bold, sits above first bullet of subsection)
// HARD RULE: indent is SUBLABEL_INDENT (60 DXA) — always left of BULLET_LEFT (360 DXA)
function catLabel(text) {
  return new Paragraph({
    spacing: { before: 100, after: 40, line: LINE, lineRule: LINE_RULE },
    indent: { left: SUBLABEL_INDENT },
    children: [new TextRun({ text, font: FONT, size: BODY_SIZE, bold: true, italics: true, color: LABEL_COLOR })]
  });
}

// Environment line — CONTRACT ONLY
// Bold "Environment: " prefix + italic tool list
// HARD RULE: indent is SUBLABEL_INDENT (60 DXA) — always left of BULLET_LEFT (360 DXA)
function environmentLine(text) {
  return new Paragraph({
    spacing: { before: 20, after: 20, line: LINE, lineRule: LINE_RULE },
    indent: { left: SUBLABEL_INDENT },
    children: [
      new TextRun({ text: 'Environment: ', font: FONT, size: BODY_SIZE, bold: true, color: LABEL_COLOR }),
      new TextRun({ text: text, font: FONT, size: BODY_SIZE, italics: true, color: ENV_COLOR })
    ]
  });
}

// Generic two-column invisible table
function twoColTable(leftChildren, rightChildren, lw) {
  lw = lw || Math.floor(CW * EXP_LEFT_PCT);
  const rw = CW - lw;
  return new Table({
    width: { size: CW, type: WidthType.DXA },
    columnWidths: [lw, rw],
    borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideH: NONE, insideV: NONE },
    rows: [new TableRow({ children: [
      new TableCell({ width: { size: lw, type: WidthType.DXA }, borders: NO_BORDER, margins: { top:0,bottom:0,left:0,right:0 }, children: leftChildren }),
      new TableCell({ width: { size: rw, type: WidthType.DXA }, borders: NO_BORDER, margins: { top:0,bottom:0,left:0,right:0 }, verticalAlign: VerticalAlign.TOP, children: rightChildren }),
    ]})]
  });
}

// Engagement header (client/title left, location/dates right)
// Client name: COMPANY_SIZE (18=9pt), bold
// Role title: BODY_SIZE (20=10pt), italic
function engagementHeader(client, title, loc, dates) {
  return twoColTable(
    [
      new Paragraph({ spacing:{before:0,after:20,line:LINE,lineRule:LINE_RULE}, children:[new TextRun({ text:client, font:FONT, size:COMPANY_SIZE, bold:true, color:COMPANY_COLOR })] }),
      new Paragraph({ spacing:{before:0,after:0, line:LINE,lineRule:LINE_RULE}, children:[new TextRun({ text:title,  font:FONT, size:BODY_SIZE, italics:true, color:META_COLOR  })] }),
    ],
    [
      new Paragraph({ spacing:{before:0,after:20,line:LINE,lineRule:LINE_RULE}, alignment:AlignmentType.RIGHT, children:[new TextRun({ text:loc,   font:FONT, size:BODY_SIZE, color:META_COLOR })] }),
      new Paragraph({ spacing:{before:0,after:0, line:LINE,lineRule:LINE_RULE}, alignment:AlignmentType.RIGHT, children:[new TextRun({ text:dates, font:FONT, size:BODY_SIZE, color:META_COLOR })] }),
    ]
  );
}

// Engagement header with supervisor row (contract-rfp only)
function engagementHeaderRFP(client, title, loc, dates, supervisorText, supervisorContact) {
  return twoColTable(
    [
      new Paragraph({ spacing:{before:0,after:20,line:LINE,lineRule:LINE_RULE}, children:[new TextRun({ text:client,         font:FONT, size:COMPANY_SIZE, bold:true,   color:COMPANY_COLOR })] }),
      new Paragraph({ spacing:{before:0,after:0, line:LINE,lineRule:LINE_RULE}, children:[new TextRun({ text:title,          font:FONT, size:BODY_SIZE, italics:true, color:META_COLOR    })] }),
      new Paragraph({ spacing:{before:0,after:0, line:LINE,lineRule:LINE_RULE}, children:[new TextRun({ text:supervisorText, font:FONT, size:BODY_SIZE, italics:true, color:META_COLOR    })] }),
    ],
    [
      new Paragraph({ spacing:{before:0,after:20,line:LINE,lineRule:LINE_RULE}, alignment:AlignmentType.RIGHT, children:[new TextRun({ text:loc,               font:FONT, size:BODY_SIZE, color:META_COLOR })] }),
      new Paragraph({ spacing:{before:0,after:0, line:LINE,lineRule:LINE_RULE}, alignment:AlignmentType.RIGHT, children:[new TextRun({ text:dates,             font:FONT, size:BODY_SIZE, color:META_COLOR })] }),
      new Paragraph({ spacing:{before:0,after:0, line:LINE,lineRule:LINE_RULE}, alignment:AlignmentType.RIGHT, children:[new TextRun({ text:supervisorContact, font:FONT, size:BODY_SIZE, color:META_COLOR })] }),
    ]
  );
}

// Notable finding block — TWO-COLUMN TABLE for title/context row (HARD RULE)
// Left cell: finding title (bold, 10pt, #111111)
// Right cell: company/place name ONLY — NO context phrases (right-aligned, 7.5pt italic, #555555)
//
// BANNED in the context (right) cell — zero tolerance:
//   "Northwind Studio / Client Project" → "Northwind Studio"
//   "Blue Maple Labs / Internship"      → "Blue Maple Labs"
//   Any phrase with "/" or "—" followed by a descriptor → strip to company name only
//   Any words like: Assessment, Engagement, Internship, Project, Role, Contract,
//                   Consulting, Advisory, Client Work, Assignment — ALL BANNED
//
// The context cell must contain a supported company, place, program, project, or
// publication name. Supported anonymized client labels are acceptable.
//
// contractBulletCheck() IS called on every finding bullet — same banned verb rules as experience bullets.
// Any FAIL is logged before rendering; rendering continues but failures are surfaced to the user.
//
// ⚠️  RETURNS AN ARRAY [headerRow, ...bulletEls] — must be spread into Document children:
//   children: [...findingBlock(title, context, buls, false), ...findingBlock(..., true), ...]
//   NOT: children: [findingBlock(...), ...]  ← WRONG: array-in-array
function findingBlock(title, context, buls, lastBlock) {
  // Schema validation — log if context was non-compliant before stripping
  const bannedContextWords = ['assessment', 'engagement', 'internship', 'project', 'role',
    'contract', 'consulting', 'advisory', 'client work', 'assignment', 'work', 'context'];
  const rawContextLower = context.toLowerCase();
  if (context.includes('/') || context.includes('—') ||
      bannedContextWords.some(w => rawContextLower.includes(w))) {
    console.warn(`CONTEXT VALIDATION: Non-compliant context value detected: "${context}" — stripped to company name only. Fix the schema so this doesn't need silent correction.`);
  }

  // Strip banned context phrases — enforce at render time as last-line defense
  const cleanContext = context
    .replace(/\s*[/|—]\s*.*/g, '')   // strip everything after / or —
    .trim();

  const lw = Math.floor(CW * EXP_LEFT_PCT), rw = CW - lw;
  const headerRow = new Table({
    width: { size: CW, type: WidthType.DXA }, columnWidths: [lw, rw],
    borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideH: NONE, insideV: NONE },
    rows: [new TableRow({ children: [
      new TableCell({ width:{size:lw,type:WidthType.DXA}, borders:NO_BORDER, margins:{top:0,bottom:0,left:0,right:0},
        children:[new Paragraph({ spacing:{before:0,after:0,line:LINE,lineRule:LINE_RULE},
          children:[new TextRun({text:title, font:FONT, size:BODY_SIZE, bold:true, color:BODY_COLOR})] })] }),
      new TableCell({ width:{size:rw,type:WidthType.DXA}, borders:NO_BORDER, margins:{top:0,bottom:0,left:0,right:0},
        children:[new Paragraph({ spacing:{before:0,after:0,line:LINE,lineRule:LINE_RULE}, alignment:AlignmentType.RIGHT,
          children:[new TextRun({text:cleanContext, font:FONT, size:FINDING_CTX_SIZE, italics:true, color:'555555'})] })] }),
    ]})]
  });
  const lastIdx = buls.length - 1;
  const bulletEls = buls.map((b, i) => {
    const check = contractBulletCheck(b);
    if (!check.pass || check.pass === 'warn') {
      console.warn(`FINDING BULLET CHECK [${check.pass === 'warn' ? 'WARN' : 'FAIL'}]: "${b.slice(0,60)}..." — ${check.reason}`);
    }
    return bullet(sanitizeBullet(b), i === lastIdx ? (lastBlock ? 3 : 2) : 0);
  });
  return [headerRow, ...bulletEls];
}

// Skills grid — two equal columns
// ⚠️  DEPRECATED FOR CONTRACT RESUMES — DO NOT USE.
// Contract resumes use skillsSection() (single-column labeled groups) — see above.
// skillsGrid() is retained for potential full-time resume use only.
// If you are rendering a contract-submission, contract-dossier, or contract-rfp resume,
// calling skillsGrid() is a hard rule violation. Use skillsSection() instead.
function skillsGrid(pairs) {
  const colW = Math.floor(CW / 2);
  function skillCell(label, value, width) {
    return new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: NO_BORDER,
      margins: { top:0, bottom:0, left:0, right:60 },
      verticalAlign: VerticalAlign.TOP,
      children: [new Paragraph({
        spacing: { before:0, after:60, line:LINE, lineRule:LINE_RULE },
        children: [
          new TextRun({ text: label + ':  ', bold:true, size:BODY_SIZE, font:FONT, color:'#1A1A1A' }),
          new TextRun({ text: value,         bold:false, size:BODY_SIZE, font:FONT, color:BODY_COLOR }),
        ]
      })]
    });
  }
  const rows = [];
  for (let i = 0; i < pairs.length; i += 2) {
    if (i + 1 >= pairs.length) {
      rows.push(new TableRow({ children: [ skillCell(pairs[i][0], pairs[i][1], CW) ] }));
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

// ─── EDUCATION / CERTIFICATIONS / PROJECTS HELPERS ───────────────────────────
// These sections have no helper in base docx templates — Claude writes them freehand,
// which is where font/size inconsistency re-enters. Use these helpers exclusively.
// All font, size, color, spacing values derive from constants. No inline literals.

```javascript
// Education block — two-column invisible table (degree+institution left, date right)
// HARD RULE: use this function for every education entry. Never write freehand.
//
// isLast: pass true for the final education entry, false for all others.
// Spacing between entries and after the last entry is controlled by the institution
// paragraph's `after` value. DOCX table cells propagate inner paragraph spacing to
// the table's external bottom gap in Word and LibreOffice — this is the correct approach.
// isLast=false → institution after: 60 DXA (3pt gap before next entry)
// isLast=true  → institution after: 0  (section header SEC_HDR_BEFORE handles the next gap)
function educationBlock(degree, institution, date, isLast) {
  const lw = Math.floor(CW * EXP_LEFT_PCT), rw = CW - lw;
  return new Table({
    width: { size: CW, type: WidthType.DXA },
    columnWidths: [lw, rw],
    borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideH: NONE, insideV: NONE },
    rows: [new TableRow({ children: [
      new TableCell({
        width: { size: lw, type: WidthType.DXA }, borders: NO_BORDER, margins: { top:0,bottom:0,left:0,right:0 },
        children: [
          new Paragraph({ spacing:{before:0,after:20,line:LINE,lineRule:LINE_RULE},
            children:[new TextRun({ text:degree, font:FONT, size:BODY_SIZE, bold:true, color:BODY_COLOR })] }),
          new Paragraph({ spacing:{before:0,after:isLast?0:60,line:LINE,lineRule:LINE_RULE},
            children:[new TextRun({ text:institution, font:FONT, size:BODY_SIZE, color:META_COLOR })] }),
        ]
      }),
      new TableCell({
        width: { size: rw, type: WidthType.DXA }, borders: NO_BORDER, margins: { top:0,bottom:0,left:0,right:0 },
        verticalAlign: VerticalAlign.TOP,
        children: [
          new Paragraph({ spacing:{before:0,after:0,line:LINE,lineRule:LINE_RULE}, alignment:AlignmentType.RIGHT,
            children:[new TextRun({ text:date, font:FONT, size:BODY_SIZE, color:META_COLOR })] }),
        ]
      }),
    ]})]
  });
}

// Certifications line — single paragraph, all certs on one line separated by · (U+00B7)
// HARD RULE: use this function. Never write a freehand paragraph for certifications.
// certs: array of strings — pre-formatted e.g. ['OSCP', 'PNPT', 'CC'] or full names
function certLine(certs) {
  const text = certs.join(' \u00B7 ');
  return new Paragraph({
    spacing: { before: 0, after: CERT_AFTER, line: LINE, lineRule: LINE_RULE },
    alignment: AlignmentType.LEFT,
    children: [new TextRun({ text, font: FONT, size: BODY_SIZE, color: BODY_COLOR })]
  });
}

// Project block — bold name line + bullets
// HARD RULE: use this function for every project entry. Never write freehand.
// ⚠️  RETURNS AN ARRAY [namePara, ...bulletEls] — must be spread into Document children:
//   children: [...projectBlock(name, bullets, false), ...projectBlock(name2, bullets2, true)]
//   NOT: children: [projectBlock(...)]  ← WRONG: array-in-array
function projectBlock(name, bullets_arr, isLast) {
  const namePara = new Paragraph({
    spacing: { before: 0, after: 80, line: LINE, lineRule: LINE_RULE },
    children: [new TextRun({ text: name, font: FONT, size: BODY_SIZE, bold: true, color: BODY_COLOR })]
  });
  const lastIdx = bullets_arr.length - 1;
  const bulletEls = bullets_arr.map((b, i) =>
    bullet(sanitizeBullet(b), i === lastIdx ? (isLast ? 0 : 3) : 0)
  );
  return [namePara, ...bulletEls];
}
```

### Bullet numbering config

**→ See "RENDERING FAILURE PREVENTION" section above (immediately after Hardcoded Layout Constants). The canonical numbering config is defined there. Copy it verbatim. Do not re-derive it here.**

**FONT CONSISTENCY — HARD RULE (applies to every element in the document):**
Every paragraph and TextRun in the document, including configured evidence, must
declare `font: FONT` and derive size from the constants block. No element may omit the
font declaration or use an inline literal size value.

**QA check:** After rendering, verify font consistency visually across Summary, Experience bullets, Skills labels, and section headers. All should be Calibri. Any section that renders in a serif font has a missing `font: FONT` declaration — find it and fix it before delivery.

### Summary — rendering reminder

```javascript
// Summary is NEVER a plain Paragraph with txt(). Do not use this pattern for summary content:
//   new Paragraph({ children: [txt('...')] })   ← WRONG — renders as prose — wrong helper
//
// The ONLY valid function for summary content is sumBullet():
//   sumBullet(sanitizeBullet(text), ['bold keyword'])   ← CORRECT — renders at 10pt as bullet
//
// If you find yourself writing new Paragraph({}) for summary text, stop — you have the wrong function.
//
// CRITICAL — LAST BULLET SPACING:
// Every summary bullet except the last gets afterDxa: 0 (default).
// The LAST summary bullet must get afterDxa: SUMMARY_AFTER (120 DXA = 6pt).
// This is the only gap between the Summary section and the Skills section header.
// Without it, Summary and Skills run together with no visual separation.
//
//   sumBullet(sanitizeBullet(bullets[0]), ['kw'])                    // ← afterDxa: 0 (default)
//   sumBullet(sanitizeBullet(bullets[1]), ['kw'])                    // ← afterDxa: 0
//   // ...
//   sumBullet(sanitizeBullet(bullets[last]), ['kw'], SUMMARY_AFTER)  // ← SUMMARY_AFTER on last only
```

---

## Document Assembly — Canonical Skeleton

**Copy this skeleton and fill in content. Do not freestyle the Document children array.**
This skeleton is the definitive reference for how to wire every helper. The spread operators (`...`) are mandatory — omitting any one of them produces an array-in-array crash or silent content drop.

```javascript
const doc = new Document({
  numbering: { config: [ /* bullets config */, /* sumBullets config */ ] },
  sections: [{
    properties: {
      page: {
        size: { width: PAGE_W, height: PAGE_H },
        margin: { top: MARGIN_T, right: MARGIN, bottom: MARGIN_B, left: MARGIN }
      }
    },
    children: [

      // ── HEADER ──────────────────────────────────────────────────────────────
      // documentHeader() returns ARRAY — spread required
      ...documentHeader(name, roleTitle, contactLine),

      // ── SUMMARY ─────────────────────────────────────────────────────────────
      hdr('SUMMARY'),
      // sumBullet() returns single Paragraph — no spread
      // CRITICAL: last bullet gets afterDxa: SUMMARY_AFTER (120) — all others get 0
      sumBullet(sanitizeBullet(summaryBullets[0]), ['keyword']),
      sumBullet(sanitizeBullet(summaryBullets[1]), ['keyword']),
      // ... bullets 3-14 ...
      sumBullet(sanitizeBullet(summaryBullets[lastIdx]), ['keyword'], SUMMARY_AFTER), // ← SUMMARY_AFTER on last only

      // ── SKILLS ──────────────────────────────────────────────────────────────
      hdr('SKILLS'),
      // skillsSection() returns ARRAY — spread required
      ...skillsSection(skillPairs),

      // ── CONFIGURED EVIDENCE (conditional) ───────────────────────────────────
      // Only include when trigger is set — omit hdr() and findingBlock() entirely if not triggered
      hdr(evidenceTitle.toUpperCase()),
      // findingBlock() returns ARRAY — spread required; lastBlock=false for all but last
      ...findingBlock(findings[0].title, findings[0].context, findings[0].bullets, false),
      ...findingBlock(findings[1].title, findings[1].context, findings[1].bullets, false),
      ...findingBlock(findings[lastIdx].title, findings[lastIdx].context, findings[lastIdx].bullets, true),

      // ── EXPERIENCE ──────────────────────────────────────────────────────────
      hdr('EXPERIENCE'),
      // engagementHeader() returns Table (single element) — no spread
      engagementHeader(client, title, loc, dates),
      // environmentLine() returns single Paragraph — no spread
      environmentLine(envText),
      // catLabel() + bullet()/bks() return single Paragraphs — no spread
      catLabel('Web & API Testing'),
      bks(sanitizeBullet(bullets[0]), 'keyword'),
      bullet(sanitizeBullet(bullets[1])),
      // ... repeat engagementHeader/environmentLine/bullets for each engagement ...

      // ── CERTIFICATIONS ──────────────────────────────────────────────────────
      hdr('CERTIFICATIONS'),
      // certLine() returns single Paragraph — no spread
      certLine(certStrings),

      // ── EDUCATION ───────────────────────────────────────────────────────────
      hdr('EDUCATION'),
      // educationBlock() returns Table (single element) — no spread
      // isLast=false for all but last entry
      educationBlock(degrees[0].degree, degrees[0].institution, degrees[0].date, false),
      educationBlock(degrees[lastIdx].degree, degrees[lastIdx].institution, degrees[lastIdx].date, true),

      // ── PROJECTS (conditional) ───────────────────────────────────────────────
      // Only include if directly relevant to JD — omit entirely otherwise
      hdr('PROJECTS'),
      // projectBlock() returns ARRAY — spread required
      ...projectBlock(projects[0].name, projects[0].bullets, false),
      ...projectBlock(projects[lastIdx].name, projects[lastIdx].bullets, true),

    ]
  }]
});
```

**Spread rules — memorise these:**
- `...documentHeader(...)` — always spread ✅
- `...skillsSection(...)` — always spread ✅
- `...findingBlock(...)` — always spread, once per finding ✅
- `...projectBlock(...)` — always spread, once per project ✅
- Everything else (`hdr`, `engagementHeader`, `environmentLine`, `catLabel`, `bullet`, `bks`, `sumBullet`, `certLine`, `educationBlock`) — single element, no spread ✅

---

| DO | DON'T |
|---|---|
| Invisible borderless `Table` for two-column rows | Tab stops — break across renderers |
| `line: LINE (270), lineRule: LINE_RULE` on every paragraph — use constants, never inline literals | Omit `lineRule` — phantom spacing breaks page count; hardcode `210` — wrong value, layout collapses |
| `LevelFormat.BULLET` numbering config for bullets | Insert `•` as unicode character directly |
| Section header bottom-border as the divider rule | Add a separate HR paragraph |
| Contact line: plain paragraph, no border property | Any border/rule/underline on the contact line — NEVER |
| `BorderStyle.NONE` on all table and cell borders | Any visible border on alignment tables |
| Left col ~74% width, right col ~26% for engagement headers | Equal column widths for engagement rows |
| `skillsSection()` for Skills — single-column labeled groups | `skillsGrid()` — two-column grid is NOT used for contract resumes |
| US Letter page size set explicitly | Default A4 from docx library |
| Cell margins all zero on alignment tables | Default cell padding pushing content out |
| Derive `CW = pageWidth - leftMargin - rightMargin` | Hardcode `CW = 9360` regardless of actual margins |
| `environmentLine()` helper before first bullet of every engagement | Embed environment tools only in bullets |
| Plain paragraph for Environment line | Put Environment line inside a table cell |
| Client name or "Confidential - [Industry]" on every engagement | Leave client name blank |
| `contractBulletCheck()` on every bullet before rendering | Skip sanitization pass |
| Keep file under 2MB — no embedded images | Include logos or background graphics |
| Contact info in body as plain paragraphs | Contact info in DOCX header/footer fields |
| Gap between sections = last bullet `after` + next `SEC_HDR_BEFORE` | Add `new Paragraph({})` spacers between sections |

**Hard rule: `new Paragraph({})` and `new Paragraph({ children: [] })` are banned everywhere in the document body.** Every gap comes from spacing constants on real content elements. A stray blank paragraph adds a full line of phantom space — that is the cause of large unexpected gaps between sections. If you see an unexpected gap, find and remove the blank paragraph causing it.

---

## What This Template Does NOT Include

Never add unless the user explicitly requests and explains why:
- Objective or goal statement
- Photo or headshot
- Full physical address (city/state only)
- "References available upon request"
- Skill ratings, bars, or icons
- Color blocks, accent colors, logos, QR codes
- A fifth page or beyond (contract-submission hard max is 4 pages)

---

## Unified QA Checklist

Run after rendering. Do not deliver until every item is checked.

### Pre-render schema validation

Run before writing a single line of DOCX code. Print this block:

```
PRE-RENDER SCHEMA VALIDATION
Configured evidence context fields:
  Entry 1: "[raw context value]" → PASS / FAIL: unsupported context
  Entry 2: "[raw context value]" → PASS / FAIL
  ...

Summary field: [10-15 bullets / prose paragraph — PASS / FAIL]
Environment lines: [present on all N engagements / MISSING on: listed employers — HALT]
```

**If any evidence context fails:** go back to the configured source and fix or omit the
entry. Never silently substitute a fallback.

**If Summary field shows prose paragraph:** HALT. Rewrite as 10-15 impact-first bullets. Do not render a prose summary.

**If any Environment line is MISSING:** HALT. Generate the missing Environment line content before rendering.

---

### Factual integrity
- [ ] No fabricated experience — all bullets traceable to library or confirmed discovery
- [ ] No tools, credentials, or responsibilities added that weren't confirmed
- [ ] All client names, dates, education, certifications match the library exactly

### Content quality
- [ ] Every bullet has at least one of: metric, scope, severity, or concrete outcome
- [ ] **Summary is a bullet list — NEVER prose.** 10-15 impact-first bullets at 10pt (`SUM_SIZE = BODY_SIZE = 20`). Each bullet opens with outcome/finding/delivery. One bold keyword per bullet max. Rendered with `sumBullet()` helper only.
- [ ] All JD Must Have terms appear verbatim in the summary bullets
- [ ] **Skills section is immediately after Summary** — no section between Summary and Skills. Hard rule, zero exceptions.
- [ ] **Every single JD Must Have term appears in the Skills grid verbatim.** Zero omissions. Verify each term from the Phase 1 Top 10 Keywords table against the rendered Skills section before delivery.
- [ ] Every Must Have term present in at least one bullet or Environment line (in addition to Skills)
- [ ] Header values equal `context.header`; no fallback contact or location was inserted.

### Language quality
- [ ] **PRE-RENDER EM DASH AUDIT COMPLETED** — confirmation block was printed before DOCX code was written. If skipped, this check fails and the output must be regenerated.
- [ ] No AI vocabulary (additionally, testament, landscape, pivotal, showcase, etc.)
- [ ] **No em dashes (`—`) anywhere** — bullets, summary, headings, skills. Zero tolerance. Verify by searching rendered text, not just source schema.
- [ ] **No double hyphens (`--`) anywhere** — not in dates, not in headings, not in body text. Zero tolerance.
- [ ] **No space-hyphen-space (` - `) as a clause connector** in body text — semicolon only.
- [ ] Single hyphens `-` used only in: compound words, technical terms, date ranges, heading separators.
- [ ] No -ing filler phrases tacked to bullet endings
- [ ] No copula avoidance (serves as, stands as, functions as)
- [ ] No banned activity phrases (responsible for, worked on, involved in)
- [ ] No banned corporate filler (leveraged, spearheaded, robust, streamlined, etc.)
- [ ] No sycophantic editorial anywhere
- [ ] Summary ends on scope/impact — not soft aspiration or character traits

### Contract-specific content
- [ ] Every engagement has an Environment line rendered before its bullets
- [ ] Environment line uses bold "Environment: " prefix + italic plain values; **indent = SUBLABEL_INDENT (60 DXA)**
- [ ] Every catLabel (subsection heading) has **indent = SUBLABEL_INDENT (60 DXA)** — visually left of bullet text
- [ ] Every Environment line is a plain paragraph — not inside a table, text box, or header
- [ ] Client name present on every engagement — never blank
- [ ] Resume title in header matches the requisition title exactly (character-for-character)
- [ ] **Section order verified:** Summary → Skills → configured evidence (if included)
      → Experience → Certifications → Education → Projects

### ATS and format
- [ ] **`sumBullets` numbering config declared** — search the rendering script for `reference: 'sumBullets'` in the `numbering.config` array. If not found: HALT, add it from the "RENDERING FAILURE PREVENTION" section above, regenerate.
- [ ] **`sumBullet()` references `'sumBullets'`** — search the script for the `sumBullet` function body. It must contain `reference: 'sumBullets'`. If it contains `reference: 'bullets'`: HALT, fix, regenerate.
- [ ] **ALL body content uses `BODY_SIZE` (20 = 10pt)** — Summary, Experience,
      Skills, Education, Certifications, configured evidence, Projects, Environment
      lines, and category labels all render at 10pt.
- [ ] **No two-tier sizing** — `BODY_SIZE = 20` and `SUM_SIZE = BODY_SIZE`. If the script declares `BODY_SIZE = 16` anywhere: HALT, fix, regenerate.
- [ ] **No stray blank paragraphs anywhere in the document body** — `new Paragraph({})` is banned. Every gap between sections comes from spacing constants only. A large unexpected visual gap = a blank paragraph; find and remove it.
- [ ] **No words running together at bold boundaries** — check rendered output for patterns like `EnforcedAPI governance` or `Validatedcloud security`. If found, the `bks()` split is trimming surrounding runs incorrectly. Fix: use raw `indexOf()` slices with no trimming.
- [ ] Section order matches chosen template exactly — no sections added or reordered
- [ ] Configured evidence is present only when `context.evidence.include` is true and
      uses `context.evidence.title`.
- [ ] Acronyms spelled out on first use in Skills and Education
- [ ] No em dashes (`—`), double hyphens (`--`), curly quotes, arrow characters, or non-standard bullet variants
- [ ] **Skills rendered as single-column labeled groups** — NOT a two-column grid. Plain paragraphs, bold label, normal value, same Calibri 10pt as all body content. `skillsSection()` helper used. `skillsGrid()` is NOT used for contract resumes.
- [ ] **Array helpers spread correctly** — `documentHeader`, `skillsSection`, `findingBlock`, `projectBlock` all spread with `...` in Document children. No array-in-array. Verify by checking the Document assembly against the canonical skeleton.
- [ ] **Last summary bullet uses `SUMMARY_AFTER`** — `sumBullet(text, kw, SUMMARY_AFTER)` on the final summary bullet only. All others use `afterDxa: 0`. Missing this collapses the gap between Summary and Skills.
- [ ] **`certLine()` uses `CERT_AFTER`** — constant declared, not inline `160`.
- [ ] **`educationBlock()` used for every education entry** — no freehand education paragraphs.
- [ ] **`certLine()` used for certifications** — no freehand certifications paragraph.
- [ ] **`projectBlock()` used for every project entry** — no freehand project paragraphs.
- [ ] **No inline arithmetic in size fields** — `BODY_SIZE+2` and `BODY_SIZE-1` are banned; `COMPANY_SIZE` and `FINDING_CTX_SIZE` used instead.
- [ ] **Font consistency verified** — open rendered DOCX and confirm every section
      uses the configured font constants.
- [ ] **Configured evidence context is supported by its source** and not silently corrected.
- [ ] No tables in Experience bullet or Environment content areas
- [ ] No DOCX header/footer fields used for any visible content
- [ ] `lineRule: "exact"` applied to all paragraphs
- [ ] `contractBulletCheck()` run — no failing bullets in final output

### File and delivery
- [ ] Filename is derived from the configured candidate name by the existing generator.
- [ ] Template/variant metadata matches the content when a variant is produced.
- [ ] File is `.docx`, under 2MB
- [ ] **contract-submission:** 3–6 pages enforced; expand if under 3, triage if over 6
- [ ] **contract-dossier:** `_dossier` in filename; no page limit applied
- [ ] **contract-rfp:** solicitation template compliance verified; government fields rendered
- [ ] `_submitted` suffix appended once actually sent
- [ ] DOCX is primary deliverable; markdown is for human review only

---

## Integration Contract

| Responsibility | Owned by |
|---|---|
| Experience library, bullet writing, summary | `resume-tailoring` |
| VMS alignment, three-placement rule, contract bullet gate | `resume-tailoring-contract-role` |
| Environment line content (the text string) | `resume-tailoring-contract-role` |
| Checkpoint 2 — match matrix, submission risks | `resume-tailoring-contract-role` |
| Template selection, artifact type, section order | `resume-tailoring-contract-role` Phase 2 |
| Environment line rendering (the DOCX element) | `resume-layout-contract` |
| Section order, visual structure, DOCX rendering | `resume-layout-contract` |
| ATS parsing safety, file format, file naming | `resume-layout-contract` |
| Unified QA checklist (final gate) | `resume-layout-contract` |

Workflow sequence:
1. `resume-tailoring` Phases 0-1: library build + JD research
2. `resume-tailoring-contract-role` Phase 1: VMS alignment table
3. `resume-tailoring-contract-role` Phase 2: template selection -> Checkpoint 1
4. `resume-tailoring-contract-role` Phase 2.5: engagement discovery
5. `resume-tailoring-contract-role` Phase 3 + Checkpoint 2: match matrix + submission risks
6. `resume-tailoring` Phase 4: generate content, populate schema with environment_line per engagement
7. `resume-layout-contract`: consume schema, render Environment lines, render DOCX, name file
8. Unified QA Checklist: run on final output -> deliver
