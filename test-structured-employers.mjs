import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  initializeMasterResume,
  importMasterResume,
  loadMasterResume,
  updateMasterResume,
  reviewMasterResume,
} from './lib/master-resume.mjs';
import { deriveExpectedEmployerNames } from './lib/candidate-config.mjs';
import { unexpectedEmployers } from './verify-resume.mjs';

function generatedWriterView(roles) {
  const root = mkdtempSync(join(tmpdir(), 'career-employer-index-'));
  try {
    mkdirSync(join(root, 'config'));
    mkdirSync(join(root, 'data'));
    writeFileSync(join(root, 'workspace.json'), JSON.stringify({
      schema_version: 1,
      profile_id: 'fictional-employer-index',
    }));
    writeFileSync(join(root, 'config', 'profile.yml'),
      'candidate:\n  full_name: Fictional Candidate\n');
    initializeMasterResume(root);
    const input = join(root, 'source.md');
    writeFileSync(input, '# Fictional career\nWorked on documented service improvements.\n');
    const { source } = importMasterResume(root, input);
    const master = loadMasterResume(root);
    master.employment = roles.map(({ id, title, employer }, index) => ({
      id,
      employer: { name: employer },
      title,
      dates: {
        start: { value: String(2010 + index * 3), precision: 'year', current: false },
        end: { value: String(2012 + index * 3), precision: 'year', current: false },
      },
      original_wording: 'Worked on documented service improvements.',
      source_refs: [{ source_id: source.id, locator: 'all' }],
      confirmation: { state: 'draft', revision: 1 },
      disclosure: { state: 'public' },
    }));
    updateMasterResume(root, master);
    return reviewMasterResume(root).writerMarkdown;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('generated structured employment authorizes actual employers without admitting role headings', () => {
  const roles = [
    { id: 'role-design', title: 'Product Designer', employer: 'Fictional Product Co.' },
    { id: 'role-security', title: 'Security Analyst', employer: 'Fictional Security Labs' },
    { id: 'role-research', title: 'Design Researcher', employer: 'Fictional Design Workshop' },
    { id: 'role-director', title: 'Director | Product Lead', employer: 'Fictional Orchard' },
  ];
  const writerView = generatedWriterView(roles);
  const expected = [
    'Fictional Product Co.',
    'Fictional Security Labs',
    'Fictional Design Workshop',
    'Fictional Orchard',
  ];
  assert.match(writerView, /### Product Designer \[role-design\]\n\n- Employer: Fictional Product Co\./);
  const employers = deriveExpectedEmployerNames(writerView);
  assert.deepEqual(employers, expected);
  for (const employer of expected) {
    assert.deepEqual(unexpectedEmployers([
      '## Professional Experience', `### ${employer} | Analyst`,
    ], employers), []);
  }
  for (const { id, title } of roles) {
    for (const heading of [title, `${title} [${id}]`]) {
      assert.equal(unexpectedEmployers([
        '## Professional Experience', `### ${heading}`,
      ], employers).length, 1, `Role heading must be rejected: ${heading}`);
    }
  }
  assert.deepEqual(unexpectedEmployers([
    '## Professional Experience', '### Invented Employer | Analyst',
  ], employers), ['Invented Employer']);
});

test('minimal audited structured heading cannot become an authorized company', () => {
  const employers = deriveExpectedEmployerNames(
    '## employment\n\n### Product Designer [role-design]\n\n- Employer: Fictional Product Co.\n',
  );
  assert.deepEqual(employers, ['Fictional Product Co.']);
  assert.deepEqual(unexpectedEmployers([
    '## Professional Experience', '### Product Designer [role-design]',
  ], employers), ['Product Designer [role-design]']);
});

test('explicit employer fields stay authoritative after other fields and deduplicate without a fixed count', () => {
  const employers = deriveExpectedEmployerNames(`## employment

### Security Lead at Platform Operations [role-platform]

- original wording: Security analyst supporting service operations.
- Employer: Fictional Product Security Studio

### Design Researcher [role-research]

- original wording: Researcher improving service operations.
* Organization: Fictional Design Collective

### Product Designer [role-return]

- Company: Fictional Product Security Studio
`);
  assert.deepEqual(employers, ['Fictional Product Security Studio', 'Fictional Design Collective']);
  assert.deepEqual(unexpectedEmployers([
    '## Professional Experience', '### Platform Operations [role-platform]',
    '### Design Researcher [role-research]', '### Product Designer [role-return]',
  ], employers), [
    'Platform Operations [role-platform]', 'Design Researcher [role-research]',
    'Product Designer [role-return]',
  ]);
  assert.deepEqual(deriveExpectedEmployerNames(generatedWriterView([
    { id: 'single-record', title: 'Product Designer', employer: 'Fictional Design Collective' },
  ])), ['Fictional Design Collective']);
});

test('an explicit field affects only its own heading and preserves adjacent legacy employers', () => {
  assert.deepEqual(deriveExpectedEmployerNames(`## Professional Experience

### Fictional Product Legacy
*Security Analyst*

### Product Designer [role-structured]
- Employer: Fictional Security Labs

### Fictional Design Legacy | Operations Analyst
- Improved a documented workflow.

## Education
### Researcher Degree [education-record]
`), ['Fictional Product Legacy', 'Fictional Security Labs', 'Fictional Design Legacy']);
});

test('legacy Markdown, bold and Pandoc employer headings retain role vocabulary in genuine company names', () => {
  assert.deepEqual(deriveExpectedEmployerNames(`## Professional Experience

### Fictional Product Security Studio
*Product Designer | 2020 - Present*

### Fictional Design Collective | Researcher
- Improved a documented workflow.

### Analyst at Fictional Orchard
- Improved a documented workflow.

## Education
`), ['Fictional Product Security Studio', 'Fictional Design Collective', 'Fictional Orchard']);
  assert.deepEqual(deriveExpectedEmployerNames(`## Professional Experience

**Fictional Product Co. --- Senior Supply Chain Analyst** | January 2022 - Present
**Fictional Security Labs** | Product Designer

## Education
`), ['Fictional Product Co.', 'Fictional Security Labs']);
  assert.deepEqual(deriveExpectedEmployerNames(`**PROFESSIONAL EXPERIENCE**

**Fictional Product Studio --- Customer Platform** Jan 2022 -- Present
*Product Designer*

**Fictional Design Labs** Jan 2020 -- Dec 2021
*Design Researcher*

**EDUCATION**
`), ['Fictional Product Studio', 'Fictional Design Labs']);
});
