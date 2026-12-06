import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { parseResume, resumeToHtml, generatePdfForDirectory, coverLetterToHtml } from './generate-html-pdf.mjs';
import { loadCandidateConfig } from './lib/candidate-config.mjs';
import { verifyVisualDirectory } from './verify-visual.mjs';

const CONFIG = {
  header: { name: 'Fictional Morgan', location: 'Remote' },
  contact: { full_name: 'Fictional Morgan', email: 'morgan@example.test', phone: '', links: [] },
  evidence: { include: true, title: 'Selected Work' },
};
const SECTIONS = {
  summary: '## Summary\nFictional product designer delivering documented outcomes.',
  experience: '## Professional Experience\n### Fictional Studio | Remote\n*Product Designer | 2020 - Present*\n- Improved a documented workflow through user research.',
  certifications: '## Certifications\n- Fictional Accessibility Certificate',
  skills: '## Skills\nResearch: Interviews | Design: Prototyping',
  education: '## Education\n### Fictional College\n*Bachelor of Design*',
};
function markdown(order) {
  return '# Fictional Morgan\n\n**Product Designer | Remote**\nmorgan@example.test\n\n'
    + order.map(key => SECTIONS[key]).join('\n\n') + '\n';
}
function headings(html) {
  return [...html.matchAll(/<div class="section-header"[^>]*>([^<]+)<\/div>/g)]
    .map(match => match[1]);
}

test('full-time consulting source order survives the public Markdown to HTML seam', () => {
  const source = markdown(['summary', 'experience', 'certifications', 'skills', 'education']);
  for (const input of [source, source.replace('## Certifications', '## Professional Certifications')]) {
    assert.deepEqual(headings(resumeToHtml(parseResume(input, CONFIG))), [
      'SUMMARY', 'PROFESSIONAL EXPERIENCE', 'CERTIFICATIONS', 'SKILLS', 'EDUCATION',
    ]);
  }
});

function workspace(source, roleType = 'FULL_TIME') {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'career-render-order-'));
  fs.mkdirSync(path.join(root, 'config'));
  const dir = path.join(root, 'output', 'Fictional Studio', 'Product Designer');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, 'config', 'profile.yml'),
    'candidate:\n  full_name: Fictional Morgan\n  email: morgan@example.test\n  location: Remote\ntarget_roles:\n  primary: [Product Designer]\nlocation:\n  country: United States\n');
  fs.writeFileSync(path.join(root, 'config', 'documents.yml'),
    'schema_version: 1\npaths:\n  output_root: output\n  staging_root: output/staging\n  interview_root: interview-prep\nartifacts:\n  pdf: true\n  docx: false\n  cover_letter: false\nevidence:\n  enabled: false\n  title: Selected Work\n  source_path: article-digest.md\npresentation:\n  header_location: candidate\n');
  fs.writeFileSync(path.join(root, 'cv.md'), source);
  fs.writeFileSync(path.join(dir, 'resume.md'), source);
  return { root, dir, config: { ...loadCandidateConfig(root, { requireCv: true }), role_type: roleType } };
}
function cleanup(root) {
  assert.equal(path.dirname(root), tmpdir());
  assert.ok(path.basename(root).startsWith('career-render-order-'));
  fs.rmSync(root, { recursive: true, force: true });
}
function pdfDetails(file) {
  const code = 'import json,sys; from pypdf import PdfReader; r=PdfReader(sys.argv[1]); print(json.dumps({"pages":len(r.pages),"text":"\\n".join(p.extract_text() or "" for p in r.pages)}))';
  const options = { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] };
  if (process.platform !== 'win32') return JSON.parse(execFileSync('python3', ['-c', code, file], options));
  const mounted = file.replace(/^([A-Za-z]):/, (_, drive) => `/mnt/${drive.toLowerCase()}`).replaceAll('\\', '/');
  return JSON.parse(execFileSync('wsl.exe', ['--exec', 'python3', '-c', code, mounted], options));
}
function saveEvidence(dir, pdf, details, label) {
  if (!process.env.RENDER_ORDER_EVIDENCE_DIR) return;
  const evidence = process.env.RENDER_ORDER_EVIDENCE_DIR;
  fs.copyFileSync(pdf, path.join(evidence, `render-order-synthetic-${label}.pdf`));
  fs.copyFileSync(path.join(dir, 'resume-rendered.html'), path.join(evidence, `render-order-synthetic-${label}.html`));
  fs.writeFileSync(path.join(evidence, `render-order-synthetic-${label}-text.json`), JSON.stringify(details, null, 2) + '\n');
}
function pdfHeadings(text) {
  const expected = ['SUMMARY', 'PROFESSIONAL EXPERIENCE', 'CERTIFICATIONS', 'SKILLS', 'EDUCATION'];
  return text.split(/\r?\n/).map(line => line.trim()).filter(line => expected.includes(line));
}

test('actual generated full-time PDF preserves consulting order and the two-page bound', { timeout: 120000 }, async () => {
  const fixture = workspace(markdown(['summary', 'experience', 'certifications', 'skills', 'education']));
  try {
    const generated = await generatePdfForDirectory(fixture.dir, fixture.config);
    assert.equal(generated.length, 1);
    const details = pdfDetails(generated[0]);
    saveEvidence(fixture.dir, generated[0], details, 'consulting');
    assert.ok(details.pages >= 1 && details.pages <= 2, `Full-time PDF has ${details.pages} pages`);
    assert.deepEqual(pdfHeadings(details.text), [
      'SUMMARY', 'PROFESSIONAL EXPERIENCE', 'CERTIFICATIONS', 'SKILLS', 'EDUCATION',
    ]);
    for (const phrase of ['Fictional Accessibility Certificate', 'Interviews', 'Bachelor of Design']) {
      assert.ok(details.text.normalize('NFKC').includes(phrase), `PDF must retain ${phrase}`);
    }
  } finally { cleanup(fixture.root); }
});

test('actual contract PDF puts Skills immediately after Summary and preserves Environment before bullets', { timeout: 120000 }, async () => {
  const source = markdown(['summary', 'experience', 'certifications', 'skills', 'education'])
    .replace('- Improved', '**Environment:** Fictional research tools\n- Improved');
  const fixture = workspace(source, 'CONTRACT');
  try {
    const generated = await generatePdfForDirectory(fixture.dir, fixture.config);
    const details = pdfDetails(generated[0]);
    saveEvidence(fixture.dir, generated[0], details, 'contract-order-probe');
    assert.deepEqual(pdfHeadings(details.text), [
      'SUMMARY', 'SKILLS', 'PROFESSIONAL EXPERIENCE', 'EDUCATION', 'CERTIFICATIONS',
    ]);
    assert.ok(details.text.indexOf('Environment:') < details.text.indexOf('Improved a documented'));
    assert.match(details.text, /Fictional research tools/);
    // This short artifact probes order only; the separate contract-routing suite enforces 3–6 pages.
  } finally { cleanup(fixture.root); }
});

test('cover contact header has no unapproved border while preserving its spacing', () => {
  const source = '# Fictional Morgan\n\n**Product Designer | Remote**\nmorgan@example.test\n\nJanuary 2, 2026\n\nHiring Team\nFictional Studio\n\nDear Hiring Team,\n\nDocumented research informs practical design decisions and implementation.\n\nFictional Morgan\n';
  const html = coverLetterToHtml(source, CONFIG);
  const contact = html.match(/<div class="contact"([^>]*)>/);
  assert.ok(contact);
  assert.doesNotMatch(contact[1], /border/i);
  assert.match(contact[1], /padding-bottom:3pt;margin-bottom:18pt/);
  assert.match(html, /Documented research informs practical design decisions/);
});

test('industry ordering and legacy full-time schemas keep their existing HTML', () => {
  const parsed = parseResume(markdown(['summary', 'experience', 'skills', 'education', 'certifications']), CONFIG);
  const html = resumeToHtml(parsed);
  assert.deepEqual(headings(html), ['SUMMARY', 'PROFESSIONAL EXPERIENCE', 'SKILLS', 'EDUCATION', 'CERTIFICATIONS']);
  const { sectionOrder, ...legacy } = parsed;
  assert.equal(resumeToHtml(legacy), html);
  const consulting = parseResume(markdown(['summary', 'experience', 'certifications', 'skills', 'education']), CONFIG);
  const blocks = value => value.split(/(?=<div class="section-header")/).sort();
  assert.deepEqual(blocks(resumeToHtml(consulting)), blocks(html), 'Moving sections must preserve every HTML block and field');
});

test('configured custom evidence and selected projects follow source order without empty sections', () => {
  const source = markdown(['summary', 'education'])
    + '\n## Documented Impact\n**Workflow study** - Fictional Studio\n- Improved a documented service workflow.\n'
    + '\n## Selected Projects\n### Fictional scheduling tool\n- Delivered a documented coordination tool.\n'
    + '\n' + SECTIONS.skills + '\n\n' + SECTIONS.experience + '\n';
  const config = { ...CONFIG, evidence: { include: true, title: 'Documented Impact' } };
  const html = resumeToHtml(parseResume(source, config));
  assert.deepEqual(headings(html), ['SUMMARY', 'EDUCATION', 'Documented Impact', 'PROJECTS', 'SKILLS', 'PROFESSIONAL EXPERIENCE']);
  for (const phrase of ['Workflow study', 'Fictional scheduling tool', 'coordination tool']) assert.ok(html.includes(phrase));
  const disabled = resumeToHtml(parseResume(source, { ...config, evidence: { ...config.evidence, include: false } }));
  assert.doesNotMatch(disabled, /Documented Impact|Workflow study/);
  assert.match(disabled, /Fictional scheduling tool/);
  assert.doesNotMatch(resumeToHtml(parseResume(markdown(['summary']) + '\n## Projects\n', CONFIG)), />PROJECTS</);
});

test('explicit schema ordering works for full-time while contract schema fallback stays canonical', () => {
  const parsed = parseResume(markdown(['summary', 'experience', 'certifications', 'skills', 'education']), CONFIG);
  assert.deepEqual(headings(resumeToHtml({ ...parsed, sectionOrder: ['summary', 'education', 'skills', 'experience', 'certifications'] })),
    ['SUMMARY', 'EDUCATION', 'SKILLS', 'PROFESSIONAL EXPERIENCE', 'CERTIFICATIONS']);
  const { sectionOrder, ...legacy } = parsed;
  assert.deepEqual(headings(resumeToHtml({ ...legacy, isContract: true })),
    ['SUMMARY', 'SKILLS', 'PROFESSIONAL EXPERIENCE', 'EDUCATION', 'CERTIFICATIONS']);
});

test('inline bold punctuation passes visual completeness while dropped words and numbers still fail', { timeout: 240000 }, async () => {
  const source = markdown(['summary', 'experience', 'skills', 'education', 'certifications'])
    .replace('Improved a documented workflow through user research.', 'Improved (**SCA**) validation across **12** services using documented controls.');
  const fixture = workspace(source);
  async function report() {
    const messages = [];
    const original = console.log;
    console.log = (...items) => messages.push(items.join(' '));
    try {
      const failures = await verifyVisualDirectory(fixture.dir, fixture.config);
      return { failures, report: messages.join('\n') };
    } finally { console.log = original; }
  }
  try {
    const generated = await generatePdfForDirectory(fixture.dir, fixture.config);
    const htmlPath = path.join(fixture.dir, 'resume-rendered.html');
    const completeHtml = fs.readFileSync(htmlPath, 'utf8');
    assert.match(completeHtml, /\(<strong>SCA<\/strong>\)/);
    const complete = await report();
    if (process.env.RENDER_ORDER_EVIDENCE_DIR) {
      fs.writeFileSync(path.join(process.env.RENDER_ORDER_EVIDENCE_DIR, 'render-order-inline-integrity-complete.json'), JSON.stringify(complete, null, 2) + '\n');
    }
    assert.equal(complete.failures, 0, complete.report);
    for (const dropped of ['validation', '12']) {
      fs.writeFileSync(htmlPath, completeHtml.replace(dropped, ''));
      const missing = await report();
      assert.ok(missing.failures > 0, `Missing ${dropped} must fail completeness`);
      assert.match(missing.report, /CONTENT INTEGRITY: Bullet missing from HTML/);
      if (process.env.RENDER_ORDER_EVIDENCE_DIR) {
        fs.writeFileSync(path.join(process.env.RENDER_ORDER_EVIDENCE_DIR, `render-order-inline-integrity-dropped-${dropped}.json`), JSON.stringify(missing, null, 2) + '\n');
      }
    }
    assert.equal(generated.length, 1);
  } finally { cleanup(fixture.root); }
});
