import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { loadCandidateConfig } from './lib/candidate-config.mjs';
import { generatePdfForDirectory } from './generate-html-pdf.mjs';

function pdfPages(file) {
  const code = 'import json,sys; from pypdf import PdfReader; r=PdfReader(sys.argv[1]); print(json.dumps([p.extract_text() or "" for p in r.pages]))';
  const options = { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] };
  if (process.platform !== 'win32') return JSON.parse(execFileSync('python3', ['-c', code, file], options));
  const mounted = file.replace(/^([A-Za-z]):/, (_, drive) => `/mnt/${drive.toLowerCase()}`).replaceAll('\\', '/');
  return JSON.parse(execFileSync('wsl.exe', ['--exec', 'python3', '-c', code, mounted], options));
}

test('actual full-time PDF keeps a boundary section heading with its first entry without losing body text', { timeout: 120000 }, async () => {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'career-section-pagination-'));
  try {
    fs.mkdirSync(path.join(root, 'config'));
    const dir = path.join(root, 'output', 'Fictional Studio', 'Product Designer');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(root, 'config', 'profile.yml'),
      'candidate:\n  full_name: Fictional Robin\n  email: robin@example.test\n  location: Remote\ntarget_roles:\n  primary: [Product Designer]\nlocation:\n  country: United States\n');
    fs.writeFileSync(path.join(root, 'config', 'documents.yml'),
      'schema_version: 1\npaths:\n  output_root: output\n  staging_root: output/staging\n  interview_root: interview-prep\nartifacts:\n  pdf: true\n  docx: false\n  cover_letter: false\nevidence:\n  enabled: false\n  title: Selected Work\n  source_path: article-digest.md\npresentation:\n  header_location: candidate\n');
    const outcomes = Array.from({ length: 37 }, (_, index) =>
      `Delivered documented workflow outcome ${String(index + 1).padStart(2, '0')} through a repeatable review.`);
    const credentials = [
      'Fictional Certification 1 - Evidence Review',
      'Fictional Certification 2 - Delivery Review',
      'Fictional Certification 3 - Research Review',
      'Fictional Certification 4 - Design Review',
      'Fictional Certification 5 - Service Review',
    ];
    const source = '# Fictional Robin\n\n**Product Designer | Remote**\nrobin@example.test\n\n'
      + '## Summary\nFictional designer delivering documented outcomes.\n\n'
      + '## Professional Experience\n### Fictional Studio | Remote\n*Product Designer | 2020 - Present*\n'
      + outcomes.map(text => `- ${text}`).join('\n')
      + '\n\n## Skills\nResearch: Interviews | Design: Prototyping\n\n'
      + '## Education\n### Fictional College\n*Bachelor of Design*\n\n'
      + '## Certifications\n' + credentials.map(text => `- ${text}`).join('\n') + '\n';
    fs.writeFileSync(path.join(root, 'cv.md'), source);
    fs.writeFileSync(path.join(dir, 'resume.md'), source);
    const config = { ...loadCandidateConfig(root, { requireCv: true }), role_type: 'FULL_TIME' };
    const generated = await generatePdfForDirectory(dir, config);
    assert.equal(generated.length, 1);
    const pages = pdfPages(generated[0]).map(text => text.normalize('NFKC'));
    const headingPage = pages.findIndex(text => /^CERTIFICATIONS\s*$/m.test(text));
    const firstEntryPage = pages.findIndex(text => text.includes(credentials[0]));
    const complete = pages.join('\n');
    if (process.env.PAGINATION_EVIDENCE_DIR) {
      const evidence = process.env.PAGINATION_EVIDENCE_DIR;
      fs.copyFileSync(generated[0], path.join(evidence, 'pagination-boundary.pdf'));
      fs.copyFileSync(path.join(dir, 'resume-rendered.html'), path.join(evidence, 'pagination-boundary.html'));
      fs.writeFileSync(path.join(evidence, 'pagination-boundary-text.json'), JSON.stringify({
        page_count: pages.length, heading_page: headingPage + 1, first_entry_page: firstEntryPage + 1,
        body_entries: outcomes.length, certification_entries: credentials.length, pages,
      }, null, 2) + '\n');
    }
    assert.ok(pages.length >= 1 && pages.length <= 2, `Full-time PDF has ${pages.length} pages`);
    for (const phrase of [...outcomes, ...credentials]) assert.ok(complete.includes(phrase), `PDF lost: ${phrase}`);
    assert.ok(headingPage >= 0, 'Section heading must be present');
    assert.ok(firstEntryPage >= 0, 'First section entry must be present');
    assert.equal(headingPage, firstEntryPage, 'CERTIFICATIONS must share a page with its first entry');
  } finally {
    assert.equal(path.dirname(root), tmpdir());
    assert.ok(path.basename(root).startsWith('career-section-pagination-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
