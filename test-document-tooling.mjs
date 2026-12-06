#!/usr/bin/env node

import assert from 'assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  loadCandidateConfig,
  resolveContainedPath,
} from './lib/candidate-config.mjs';
import {
  candidateFileStem,
  contactLine,
  coverLetterToHtml,
  generatePdfForDirectory,
  parseResume,
  resumeToHtml,
} from './generate-html-pdf.mjs';
import {
  generateDocxForDirectory,
  TIER,
} from './generate-resume-docx.mjs';
import {
  extractExperienceEmployers,
  unexpectedEmployers,
} from './verify-resume.mjs';
import { contractBulletRange } from './verify-resume-contract.mjs';
import { verifyCoverLetterDirectory } from './verify-cover-letter.mjs';
import {
  getPageCount,
  pageCountIssue,
  parsePdfPageCountText,
  verifyVisualDirectory,
} from './verify-visual.mjs';
import { inspectStaging } from './check-unapplied.mjs';
import { updateAppliedStatuses } from './mark-applied.mjs';
import { updatePipelineFile } from './pipeline-updater.mjs';

const PROJECT_ROOT = path.dirname(fileURLToPath(import.meta.url));

const PROFILE = `candidate:
  full_name: "Avery Rowan"
  email: "avery.rowan@example.test"
  phone: "+1-555-0100"
  location: "Portland, OR"
  linkedin: "linkedin.example.test/in/avery-rowan"
  portfolio_url: ""
  github: ""
target_roles:
  primary:
    - "Product Designer"
location:
  country: "United States"
search_preferences:
  target_locations:
    - "Portland, OR"
`;

function documents({ evidenceEnabled = true, evidenceTitle = 'Selected Work' } = {}) {
  const titleLine = evidenceTitle === null ? '' : `  title: "${evidenceTitle}"\n`;
  return `schema_version: 1
paths:
  output_root: "output"
  staging_root: "output/staging"
  interview_root: "interview-prep"
artifacts:
  pdf: true
  docx: true
  cover_letter: true
evidence:
  enabled: ${evidenceEnabled}
${titleLine}  source_path: "article-digest.md"
presentation:
  header_location: "candidate"
`;
}

const CV = `# CV

## Experience
### Northwind Studio
*Product Designer | 2022 - Present*
- Improved a documented workflow.

### Blue Maple Labs
*Design Researcher | 2020 - 2022*
- Delivered a documented research program.
`;

const RESUME = `# Source Header

**Product Designer | Source Location**
source@example.test

## Summary
Product designer focused on measurable customer outcomes and clear collaboration.

## Selected Work
**Checkout study - Northwind Studio**
- Reduced a documented task from five steps to three using moderated research.

## Experience
### Northwind Studio | Remote
*Product Designer | 2022 - Present*
- **Reduced** a documented task from five steps to three using moderated research.
- **Improved** completion by 20% through prototype testing with customer groups.
- **Delivered** a reusable component workflow using a shared design system.

### Blue Maple Labs | Remote
*Design Researcher | 2020 - 2022*
- **Produced** 12 research reports using interviews and usability studies.
- **Enabled** two product teams to prioritize validated customer needs.
- **Reduced** review time by 30% through a structured findings repository.

## Skills
Research: Interviews, Usability Testing | Design: Prototyping, Design Systems

## Education
### Fictional Arts College
*Bachelor of Design*

## Certifications
- Fictional Accessibility Certificate
`;

const COVER_LETTER = `# Source Header

**Product Designer | Source Location**
source@example.test

January 2, 2026

Hiring Team
Paper Kite Company

Dear Hiring Team,

Customer research is most useful when it changes a product decision. At Paper Kite Company, this role can connect evidence to practical design choices.

The attached work shows a consistent pattern of reducing friction through interviews, prototype testing, and clear design-system decisions.

Paper Kite Company needs a designer who can work across research and delivery while keeping decisions understandable to partners.

That combination of evidence, collaboration, and implementation discipline is the contribution I would bring to the team.

Avery Rowan
avery.rowan@example.test · +1-555-0100 · linkedin.example.test/in/avery-rowan
`;

function writeFixture(root) {
  fs.mkdirSync(path.join(root, 'config'), { recursive: true });
  fs.mkdirSync(path.join(root, 'output', 'Paper Kite Company', 'Product Designer'), {
    recursive: true,
  });
  fs.mkdirSync(path.join(root, 'output', 'staging'), { recursive: true });
  fs.writeFileSync(path.join(root, 'config', 'profile.yml'), PROFILE);
  fs.writeFileSync(path.join(root, 'config', 'documents.yml'), documents());
  fs.writeFileSync(path.join(root, 'cv.md'), CV);
  fs.writeFileSync(path.join(root, 'article-digest.md'), '- Documented launch evidence.\n');
  const roleDir = path.join(root, 'output', 'Paper Kite Company', 'Product Designer');
  fs.writeFileSync(path.join(roleDir, 'resume.md'), RESUME);
  fs.writeFileSync(path.join(roleDir, 'cover-letter.md'), COVER_LETTER);
  return roleDir;
}

async function main() {
  const fixture = fs.mkdtempSync(path.join(PROJECT_ROOT, '.document-tooling-test-'));
  try {
    const roleDir = writeFixture(fixture);
    const config = loadCandidateConfig(fixture, { requireCv: true });

    assert.deepEqual(
      config.cv.expected_employers,
      ['Northwind Studio', 'Blue Maple Labs'],
    );
    assert.equal(config.header.name, 'Avery Rowan');
    assert.equal(config.header.location, 'Portland, OR');
    assert.equal(
      contactLine(config),
      'avery.rowan@example.test · +1-555-0100 · linkedin.example.test/in/avery-rowan',
    );

    const parsed = parseResume(RESUME, config);
    const resumeHtml = resumeToHtml(parsed);
    assert.equal(parsed.name, 'Avery Rowan');
    assert.equal(parsed.roleLocation, 'Portland, OR');
    assert.match(resumeHtml, /Avery Rowan/);
    assert.match(resumeHtml, /Selected Work/);
    assert.doesNotMatch(resumeHtml, /Source Header/);

    const coverHtml = coverLetterToHtml(COVER_LETTER, config);
    assert.match(coverHtml, /AVERY ROWAN/);
    assert.match(coverHtml, /avery\.rowan@example\.test/);
    assert.doesNotMatch(coverHtml, /undefined|Portfolio|GitHub/);
    assert.equal(candidateFileStem(config.contact.full_name), 'Avery-Rowan');

    const resumeLines = RESUME.split('\n');
    assert.deepEqual(
      extractExperienceEmployers(resumeLines),
      ['Northwind Studio', 'Blue Maple Labs'],
    );
    assert.deepEqual(
      unexpectedEmployers(resumeLines, config.cv.expected_employers),
      [],
    );
    assert.deepEqual(
      unexpectedEmployers(
        RESUME.replace('### Blue Maple Labs | Remote', '### Invented Employer | Remote').split('\n'),
        config.cv.expected_employers,
      ),
      ['Invented Employer'],
    );
    assert.deepEqual(contractBulletRange(0), { min: 12, max: 15 });
    assert.deepEqual(contractBulletRange(1), { min: 3, max: 6 });
    assert.equal(pageCountIssue(1, false), '');
    assert.equal(pageCountIssue(2, false), '');
    assert.match(pageCountIssue(3, false), /max 2/);
    assert.equal(pageCountIssue(3, true), '');
    assert.match(pageCountIssue(7, true), /max 6/);

    fs.writeFileSync(
      path.join(fixture, 'config', 'documents.yml'),
      documents({ evidenceEnabled: false, evidenceTitle: null }),
    );
    const evidenceOff = loadCandidateConfig(fixture, { requireCv: true });
    assert.equal(evidenceOff.evidence.include, false);
    assert.equal(evidenceOff.evidence.title, '');
    const evidenceOffHtml = resumeToHtml(parseResume(RESUME, evidenceOff));
    assert.doesNotMatch(evidenceOffHtml, /Selected Work|Checkout study/);

    assert.throws(
      () => resolveContainedPath(
        config.paths.output_root,
        path.join(fixture, 'outside-role'),
        'Role output directory',
      ),
      /must stay inside/,
    );
    const escapeDir = path.join(fixture, 'escape');
    fs.mkdirSync(escapeDir);
    fs.symlinkSync(escapeDir, path.join(config.paths.output_root, 'escape-link'), process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(
      () => resolveContainedPath(
        config.paths.output_root,
        path.join(config.paths.output_root, 'escape-link', 'role'),
        'Role output directory',
      ),
      /symlink outside/,
    );

    const looseFile = path.join(config.paths.staging_root, 'loose.pdf');
    const stagedDir = path.join(config.paths.staging_root, 'Paper Kite Company - Product Designer');
    fs.writeFileSync(looseFile, 'loose');
    fs.mkdirSync(stagedDir);
    inspectStaging(config, { fix: true });
    assert.equal(fs.existsSync(looseFile), false);
    assert.equal(fs.existsSync(stagedDir), true);

    const tracker = [
      '| # | Date | Company | Role | Score | Status | PDF | Report | Notes |',
      '|---|---|---|---|---|---|---|---|---|',
      '| 1 | 2026-01-01 | Paper Kite Company | Product Designer | 4.5 | eVaLuAtEd | yes | yes | keep |',
      '| 2 | 2026-01-01 | Paper Kite Holdings | Product Designer | 4.0 | Evaluated | yes | yes | keep |',
    ].join('\n');
    const applied = updateAppliedStatuses(
      tracker,
      ['paper kite company - PRODUCT DESIGNER'],
    );
    assert.equal(applied.changes.length, 1);
    assert.match(applied.content, /Paper Kite Company .* Applied /);
    assert.match(applied.content, /Paper Kite Holdings .* Evaluated /);

    const pipelinePath = path.join(fixture, 'pipeline.md');
    const pipelineOriginal = '- [ ] https://jobs.example.test/one | AUDIT: keep\n';
    fs.writeFileSync(pipelinePath, pipelineOriginal, { mode: 0o640 });
    const originalMode = fs.statSync(pipelinePath).mode & 0o777;
    updatePipelineFile(pipelinePath, [{
      url: 'jobs.example.test/one',
      to: '[→]',
      append: '| REVIEW: complete',
    }]);
    const pipelineUpdated = fs.readFileSync(pipelinePath, 'utf8');
    assert.match(pipelineUpdated, /- \[→\]/);
    assert.match(pipelineUpdated, /AUDIT: keep/);
    assert.match(pipelineUpdated, /REVIEW: complete/);
    assert.equal(fs.statSync(pipelinePath).mode & 0o777, originalMode);
    assert.equal(
      fs.readdirSync(fixture).some(name => name.startsWith('.pipeline.md.')),
      false,
    );

    fs.writeFileSync(pipelinePath, pipelineOriginal);
    assert.throws(
      () => updatePipelineFile(pipelinePath, [
        { url: 'jobs.example.test/one', to: '[→]' },
        { url: 'jobs.example.test/missing', to: '[x]' },
      ]),
      /No line matches/,
    );
    assert.equal(fs.readFileSync(pipelinePath, 'utf8'), pipelineOriginal);

    const syntheticPdf = [
      '1 0 obj',
      '<< /Type /Pages /Kids [2 0 R] /Count 7 >>',
      'endobj',
      '9 0 obj',
      '<< /Type /Outlines /Count 99 >>',
      'endobj',
    ].join('\n');
    assert.equal(parsePdfPageCountText(syntheticPdf), 7);

    await assert.rejects(
      () => generatePdfForDirectory(roleDir, {
        ...config,
        artifacts: { ...config.artifacts, pdf: false },
      }),
      /pdf is disabled/,
    );
    await assert.rejects(
      () => generateDocxForDirectory(roleDir, TIER.a, {
        ...config,
        artifacts: { ...config.artifacts, docx: false },
      }),
      /docx is disabled/,
    );
    assert.throws(
      () => verifyCoverLetterDirectory(roleDir, {
        ...config,
        artifacts: { ...config.artifacts, cover_letter: false },
      }),
      /cover_letter is disabled/,
    );

    await generateDocxForDirectory(roleDir, TIER.a, config);
    const resumeDocx = path.join(roleDir, 'Avery-Rowan-Resume.docx');
    const coverDocx = path.join(roleDir, 'Avery-Rowan-Cover-Letter.docx');
    assert.ok(fs.statSync(resumeDocx).size > 1000);
    assert.ok(fs.statSync(coverDocx).size > 1000);

    fs.writeFileSync(
      path.join(roleDir, 'resume.md'),
      RESUME
        .replace('# Source Header', '# Avery Rowan')
        .replace('**Product Designer | Source Location**', '**Product Designer | Portland, OR**')
        .replace('source@example.test', 'avery.rowan@example.test · +1-555-0100 · linkedin.example.test/in/avery-rowan'),
    );
    fs.writeFileSync(
      path.join(roleDir, 'cover-letter.md'),
      COVER_LETTER
        .replace('# Source Header', '# Avery Rowan')
        .replace('**Product Designer | Source Location**', '**Product Designer | Portland, OR**')
        .replace('source@example.test', 'avery.rowan@example.test · +1-555-0100 · linkedin.example.test/in/avery-rowan'),
    );
    const generatedPdfs = await generatePdfForDirectory(roleDir, config);
    const resumePdf = path.join(roleDir, 'Avery-Rowan-Resume.pdf');
    const coverPdf = path.join(roleDir, 'Avery-Rowan-Cover-Letter.pdf');
    assert.deepEqual(generatedPdfs.sort(), [coverPdf, resumePdf].sort());
    assert.equal(fs.readFileSync(resumePdf).subarray(0, 5).toString(), '%PDF-');
    assert.ok(fs.statSync(resumePdf).size > 5000);
    assert.ok(fs.statSync(coverPdf).size > 5000);
    assert.ok(getPageCount(resumePdf) >= 1);
    assert.equal(await verifyVisualDirectory(roleDir, config), 0);

    console.log('Document tooling tests passed.');
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
