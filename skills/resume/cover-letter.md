---
name: cover-letter
description: Canonical one-page, evidence-backed cover-letter workflow for any profession.
---

# Cover letter

Generate a cover letter only when `context.artifacts.cover_letter` is true and the
application channel accepts one. The letter complements the resume; it is not a prose
copy of it.

## Mandatory inputs

Follow `candidate-context.md`. Run `node candidate-context.mjs --json`, require
`ready: true`, and read:

- `cv.md`;
- `config/profile.yml`;
- `config/documents.yml`;
- the complete JD;
- the role's research card and Match Matrix;
- the configured evidence source when `context.evidence.include` is true;
- applicable story sources.

Use `context.header` and `context.contact` for every identity/contact field. Write
`cover-letter.md` in the role directory under `context.paths.output_root.absolute`.
Never use a fallback name, address, contact line, filename, or output path.

## 1. Hook selection

Select the strongest supported story for this JD. Score each candidate story:

| Signal | Points |
|---|---:|
| Direct target-company/product/team evidence | +4 |
| Primary JD domain match | +3 |
| Exact supported method/tool/constraint match | +2 |
| Complete action-to-result chain | +2 |
| Independently verifiable or rare proof | +1 |
| Builder/delivery signal | +1 |

Record the scored candidates in the research card. Choose the highest total that is
not stale, overused, or redundant with the resume's opening. Specificity breaks ties.

If `context.evidence.include` is false, select from CV and story sources only. If true,
use the configured source and evidence title; never substitute a remembered story.

### Conditional security hook branch

Apply only when the JD/profile/evidence indicates security. A verified exploit chain,
finding, threat model, control improvement, disclosure, or security tool may be a hook.
Unreported evidence must stay sanitized. Security is not a universal default.

For other domains, use the equivalent strongest proof: a product decision, customer
outcome, process recovery, research insight, launch, negotiation, analysis, design,
teaching result, or delivered artifact.

## 2. Company research

Before drafting the company-fit paragraph:

1. Read the JD for named products, systems, customers, constraints, and team mandate.
2. Research the relevant product/team/domain using current public sources when network
   access is available.
3. Prefer direct candidate evidence about the target over public marketing material.
4. Name only verified company-specific facts.
5. If 2 focused searches produce no useful specific, merge a short honest fit sentence
   into paragraph 2. Do not invent a paragraph from mission-copy filler.

Security-only searches such as bug bounty, threat model, CISO, AppSec, disclosure
program, or security engineering blog are allowed only in the conditional security
branch. Otherwise research the profession-relevant product, team, market, users,
methods, and operating environment.

## 3. Required structure

The letter is 4 paragraphs, with a fifth only when a real gap or transition needs a
short explanation. Maximum 1 page.

### Header

Markdown starts with:

```markdown
# [CONTEXT.HEADER.NAME IN UPPERCASE]

**[Exact JD role title] | [context.header.location when present]**
[context.header.items joined with middle dots]
```

Do not bold the H1 name. Omit empty contact items. Use the same header values and visual
style as the resume.

### Date, address block, and salutation

Include:

```text
[Absolute date]

[Hiring manager name or Hiring Team]
[Team/department when known]
[Company]
[Role location when known]

Dear [Name or Hiring Team],
```

- Use a verified manager name only.
- Do not invent a department or address.
- Use an absolute date, never "today" or "recently".
- A missing verified location may be omitted rather than guessed.

### Paragraph 1: proof hook

Open with a supported event, outcome, decision, or problem. It must contain enough
detail that a generic applicant could not have written it.

- 3-5 sentences.
- Do not open with "I am applying", a credential, degree, years claim, company name,
  or marketing slogan.
- End on the most interesting consequence or unresolved question.
- Do not paste a resume bullet verbatim.

### Paragraph 2: scope and trust

Explain why the reader should trust the candidate at the scale and responsibility this
role requires.

- 3-6 sentences.
- Use supported environments, artifacts, outcomes, stakeholders, or scope.
- Connect 2-3 high-priority JD requirements to proof.
- Do not list tools without explaining what they enabled.
- Address a material Match Matrix gap honestly when useful; never disguise it.

### Paragraph 3: why this company

Name a verified product, team, technology, customer problem, research output, operating
constraint, or role mandate. Connect it to how the candidate works.

- 2-4 sentences.
- Direct candidate evidence about the target outranks web research.
- Explain the fit rather than praising the company.
- If the paragraph works after swapping the company name, rewrite it.

### Paragraph 4: closing signal

Connect the role's most important need to a concrete contribution or discussion the
candidate can offer.

- 2-3 sentences.
- End with a specific offer, such as walking through a method, example, portfolio item,
  analysis, or decision.
- No "I look forward to hearing from you" or "thank you for your consideration".
- Do not summarize the whole letter.

### Signature

Use the candidate's configured name and available direct contact items. Do not require
a portfolio, phone, or social URL that the profile does not contain.

No "Sincerely", "Best", or "References available upon request".

## 4. Factuality and privacy

- Every candidate claim traces to CV, profile, configured evidence, confirmed story,
  Match Matrix, or the JD.
- Do not invent a finding, client, product interaction, project, metric, credential,
  employer, work-authorization fact, or compensation value.
- Do not reveal embargoed, NDA-restricted, or unreported technical detail.
- Do not claim direct target-company experience unless the source supports it.
- Use absolute dates for time-sensitive claims.
- Do not reuse a prior letter without rescoring and rechecking every company fact.

## 5. Voice and humanization

Write like a practitioner speaking to another practitioner.

Hard bans:

- em dash, double hyphen, or spaced-hyphen clause connector;
- "passionate about", "proven track record", "cutting-edge", "innovative";
- "I am writing to express", "your mission resonates", "excited to";
- "leveraged", "spearheaded", "serves as", "functions as";
- filler `-ing` tails;
- identical paragraph rhythm;
- unsupported adjectives and superlatives.

Required:

- concrete nouns and verbs;
- natural contractions when appropriate;
- varied sentence length;
- 1 idea per paragraph;
- company-specific language;
- no invented imperfection or fake personal anecdote.

Run 2 passes:

1. Pattern scan for banned vocabulary, punctuation, generic claims, and repeated rhythm.
2. Anti-AI audit: identify what still sounds templated, then rewrite it.

Read the letter aloud. If it sounds like a press release, it is not done.

## 6. Visual and artifact rules

- Maximum 1 page.
- Same candidate header, font family, colors, margins, and hierarchy as the resume.
- Plain narrative body; no skills grid, resume bullet list, icons, image, QR code, or
  decorative sidebar.
- Use the existing document generators rather than copying rendering code into prompts.
- Run generators only for enabled artifacts:
  - PDF when `context.artifacts.pdf` is true.
  - DOCX when `context.artifacts.docx` is true.
- Pass the role directory to each generator.
- Existing scripts derive candidate-safe filenames from context.

## 7. Pre-delivery checklist

### Content

- [ ] Hook scored against this JD and backed by a source.
- [ ] Paragraph 1 is specific and does not open with a generic application statement.
- [ ] Paragraph 2 proves scope instead of restating the resume.
- [ ] Paragraph 3 names a verified company-specific fact or is honestly compressed.
- [ ] Paragraph 4 ends on a concrete offer.
- [ ] Material gaps are honest.
- [ ] No unsupported claim or stale relative date.

### Structure

- [ ] Configured H1 header, role line, contact line, date, address block, salutation,
      4-paragraph body, and signature are present where data exists.
- [ ] No invented manager, department, address, or contact item.
- [ ] One page maximum.

### Language

- [ ] No banned punctuation or phrases.
- [ ] Humanizer passes complete.
- [ ] Sentence rhythm is varied and natural.
- [ ] Company-name swap test fails, meaning the letter is truly specific.

### Delivery

- [ ] `cover-letter.md` is in the role directory.
- [ ] Only requested PDF/DOCX artifacts were generated.
- [ ] `node verify-cover-letter.mjs "[role-directory]"` passes.
- [ ] Any failure is reported; missing/failed artifacts are not described as complete.
- [ ] Candidate review and manual submission remain required.
