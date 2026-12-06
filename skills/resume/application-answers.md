---
name: application-answers
description: Canonical factual, company-specific rules for free-text and factual job-application answers.
---

# Application answer guide

Before answering, follow `candidate-context.md`: run
`node candidate-context.mjs --json` and read `cv.md`, `config/profile.yml`,
`config/documents.yml`, the JD, and applicable evidence/story sources.

Application answers are screening material. They must be specific enough to prove
fit, short enough to respect the field, and honest enough to survive follow-up.

## Core rules

1. **Their question, their language, candidate proof.** Mirror an exact JD term only
   when the candidate can support it.
2. **Evidence over traits.** Replace self-descriptions with a documented action,
   artifact, outcome, or decision.
3. **One developed idea.** Use the strongest relevant story instead of listing many.
4. **Answer the actual field.** Respect character limits and required format.
5. **Do not open with "I" when a stronger subject exists.** Start with the product,
   problem, outcome, or decision. Natural first-person usage later is fine.
6. **Never infer factual form answers.** Work authorization, sponsorship, citizenship,
   clearance, compensation, availability, location, disability, demographic, criminal
   history, and consent answers come only from the current profile or the candidate.
7. **Manual submission only.** Draft or stage answers; never accept terms or submit.

## Answer workflow

1. Classify the question: motivation, values, experience, factual eligibility,
   compensation, logistics, or optional additional information.
2. Extract the field limit and any required format.
3. Identify the best supported evidence and its source.
4. Draft the shortest complete answer.
5. Run the factuality, company-specificity, and humanization checks below.
6. Save role-specific answers as `application-questions.md` in the role directory.

## "Why this company?" or "Why this role?"

What it tests: whether the application is deliberate and whether the candidate
understands the real work.

Structure:

1. A specific product, team, customer problem, operating constraint, or domain signal.
2. A supported candidate example that maps to it.
3. The contribution or learning edge that makes this role distinct.

If swapping the company name leaves the answer intact, it is too generic.

Fictional profession-neutral example:

> Northwind's move from custom client reports to a shared analytics product creates the
> exact adoption problem this role describes. In a prior engagement, a documented
> research workflow reduced decision time for 2 product teams by turning interviews
> into a reusable evidence repository. The appeal here is applying that same
> evidence-to-delivery loop inside the product team that owns the decision.

Banned:

- marketing-copy restatement;
- "your mission resonates";
- enthusiasm without proof;
- generic claims that apply to every peer company.

## Values or meaningful-action questions

Use 1 story where the candidate made a real choice, invested effort, or protected a
quality standard without a guaranteed reward.

Structure: situation, decision, action, observable impact, reason.

Possible sources, only when supported:

- mentoring or teaching;
- community or open-source contribution;
- responsible escalation or disclosure;
- accessibility or quality improvement;
- refusing an unsupported shortcut;
- building a reusable tool or guide for others.

Do not moralize. The action carries the value.

## Experience or "tell us about..." questions

Use STAR+R:

- **Situation:** enough context to understand the constraint.
- **Task:** the candidate's responsibility.
- **Action:** the specific method and individual contribution.
- **Result:** a supported outcome, scope, or decision.
- **Reflection:** what changed in the candidate's approach.

Prefer 1 complete story. Do not combine unrelated stories to manufacture breadth.
Keep employers, titles, dates, metrics, and tools exact.

## Additional information

Use only when there is meaningful context beyond the resume:

- direct company/product evidence;
- supported publication, project, research, award, or contribution;
- a career transition or gap that needs clear framing;
- an accessibility or logistics note the candidate asked to include;
- a differentiator that did not fit elsewhere.

Do not repeat the resume, insert salary unprompted, or write a desperation statement.
Omit the answer when the field is optional and no useful supported context exists.

## Source and referral

Answer the actual discovery source. Use the tracker/task input or ask the candidate.
Never invent a referral or name a person who did not refer the candidate.

## Compensation

Use `context.targets.compensation` and the JD's stated range.

- If the profile has no current target, do not invent one.
- Do not convert currencies or normalize salary/hourly values without stating the basis.
- For a required numeric field, use a candidate-confirmed value.
- For free text, state the supported range and any documented flexibility plainly.
- Contract rates and full-time annual compensation are separate; never convert one
  into the other without candidate approval.

## Work authorization, sponsorship, citizenship, and clearance

These are factual legal/logistics questions, not writing prompts.

1. Read the exact current values in the profile.
2. Match the exact jurisdiction and wording of the question.
3. If the answer is not explicit, mark it `NEEDS CANDIDATE CONFIRMATION`.
4. Do not reuse an answer from another application or infer it from location.
5. Never claim a clearance, status, sponsorship need, or citizenship not explicitly
   present in the current profile.

## Availability, relocation, travel, and location

Use current profile preferences. Distinguish:

- current location;
- target location;
- relocation willingness;
- onsite frequency;
- travel percentage;
- start-date availability.

Do not turn a general preference into a binding commitment.

## Conditional domain detail

Use profession-specific language only when supported by the JD/profile/evidence.

- Security examples may name a verified finding, disclosure, threat model, control, or
  methodology only in the security branch.
- Design examples may use research methods, prototypes, design systems, and usability
  outcomes.
- Operations examples may use process controls, service levels, incident reduction,
  and throughput.
- Sales examples may use territory, pipeline, cycle, retention, and revenue evidence.

For any other field, derive the equivalent artifacts and proof from the candidate's
actual material. Never force security terminology into a general answer.

## Writing and humanization rules

- No fabricated claims or unsupported adjectives.
- No em dash, double hyphen, or spaced-hyphen clause connector.
- Avoid canned phrases such as "passionate about", "proven track record",
  "cutting-edge", "I am writing to express", "I look forward to", and
  "thank you for your consideration".
- Use direct verbs, specific nouns, and natural sentence-length variation.
- Do not stack 3 parallel claims merely for rhythm.
- Keep technical terms exact when they are evidence-backed.
- Read aloud. Rewrite press-release or template language.

## Final gate

For every answer, verify:

1. **Question fit:** it answers the field asked.
2. **Source:** every factual claim maps to profile, CV, evidence, story source, JD, or
   tracker input.
3. **Specificity:** it contains at least 1 concrete supported detail when the field
   calls for evidence.
4. **Company fit:** company-specific answers fail the swap-name test.
5. **Honesty:** unknown factual/legal answers are flagged, not guessed.
6. **Length:** it fits the field without truncating the result.
7. **Voice:** banned patterns are gone and the answer reads naturally.
8. **Authority:** the answer is saved locally for candidate review and manual submission.
