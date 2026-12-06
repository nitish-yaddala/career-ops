import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { generatePdfForDirectory } from './generate-html-pdf.mjs';
import { loadCandidateConfig } from './lib/candidate-config.mjs';

const RESUME = '# Fictional Path\n\n**Product Designer | Remote**\npath@example.test\n\n## Summary\nFictional designer delivering documented outcomes.\n\n## Professional Experience\n### Fictional Studio | Remote\n*Product Designer | 2020 - Present*\n- Improved a documented workflow through user research.\n\n## Skills\nResearch: Interviews | Design: Prototyping\n\n## Education\n### Fictional College\n*Bachelor of Design*\n\n## Certifications\n- Fictional Accessibility Certificate\n';
const COVER = '# Fictional Path\n\n**Product Designer | Remote**\npath@example.test\n\nJanuary 2, 2026\n\nHiring Team\nFictional Studio\n\nDear Hiring Team,\n\nTransport fixture cover content remains readable at the unchanged output path.\n\nFictional Path\n';

function fixture({ long = false, special = false } = {}) {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'career-render-paths-'));
  const outputName = special ? 'output # résumé 工程' : 'output';
  const outputRoot = path.join(root, outputName);
  const company = 'Fictional Studio';
  let role = special ? 'Product Design # résumé 工程' : 'Product Designer';
  if (long) {
    const prefix = path.join(outputRoot, company) + path.sep;
    const suffix = path.sep + 'Fictional-Path-Cover-Letter.pdf';
    role = 'Product Designer ' + 'x'.repeat(245 - prefix.length - suffix.length - 'Product Designer '.length);
  }
  const dir = path.join(outputRoot, company, role);
  fs.mkdirSync(path.join(root, 'config'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, 'config', 'profile.yml'),
    'candidate:\n  full_name: Fictional Path\n  email: path@example.test\n  location: Remote\ntarget_roles:\n  primary: [Product Designer]\nlocation:\n  country: United States\n');
  fs.writeFileSync(path.join(root, 'config', 'documents.yml'),
    `schema_version: 1\npaths:\n  output_root: ${JSON.stringify(outputName)}\n  staging_root: ${JSON.stringify(outputName + '/staging')}\n  interview_root: interview-prep\nartifacts:\n  pdf: true\n  docx: false\n  cover_letter: true\nevidence:\n  enabled: false\n  title: Selected Work\n  source_path: article-digest.md\npresentation:\n  header_location: candidate\n`);
  fs.writeFileSync(path.join(root, 'cv.md'), RESUME);
  fs.writeFileSync(path.join(dir, 'resume.md'), RESUME);
  fs.writeFileSync(path.join(dir, 'cover-letter.md'), COVER);
  return { root, dir, outputRoot, config: { ...loadCandidateConfig(root, { requireCv: true }), role_type: 'FULL_TIME' } };
}
function cleanup(root) {
  assert.equal(path.dirname(root), tmpdir());
  assert.ok(path.basename(root).startsWith('career-render-paths-'));
  fs.rmSync(root, { recursive: true, force: true });
}
function htmlFiles(root) {
  return fs.readdirSync(root, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(root, entry.name);
    return entry.isDirectory() ? htmlFiles(file) : entry.name.endsWith('.html') ? [file] : [];
  });
}
function pdfDetails(file) {
  const code = 'import json,sys; from pypdf import PdfReader; r=PdfReader(sys.argv[1]); fonts=sorted({str(f.get_object().get("/BaseFont")) for p in r.pages for f in p["/Resources"]["/Font"].values()}); print(json.dumps({"pages":len(r.pages),"fonts":fonts,"text":"\\n".join(p.extract_text() or "" for p in r.pages)}))';
  const options = { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] };
  if (process.platform !== 'win32') return JSON.parse(execFileSync('python3', ['-c', code, file], options));
  const mounted = file.replace(/^([A-Za-z]):/, (_, drive) => `/mnt/${drive.toLowerCase()}`).replaceAll('\\', '/');
  return JSON.parse(execFileSync('wsl.exe', ['--exec', 'python3', '-c', code, mounted], options));
}
async function observeLoads(action, { failLoad = false } = {}) {
  const loads = [];
  const launch = chromium.launch;
  chromium.launch = async function (...args) {
    const browser = await launch.apply(this, args);
    const newContext = browser.newContext;
    browser.newContext = async function (...contextArgs) {
      const context = await newContext.apply(this, contextArgs);
      const newPage = context.newPage;
      context.newPage = async function (...pageArgs) {
        const page = await newPage.apply(this, pageArgs);
        const goto = page.goto;
        page.goto = async function (url, ...options) {
          const file = fileURLToPath(url);
          loads.push({ url, file, length: file.length, exists: fs.existsSync(file) });
          if (failLoad) throw new Error('Synthetic failed HTML load');
          return goto.call(this, url, ...options);
        };
        return page;
      };
      return context;
    };
    return browser;
  };
  try { return { result: await action(), loads }; }
  catch (error) { error.observedLoads = loads; throw error; }
  finally { chromium.launch = launch; }
}
function evidence(name, value) {
  if (process.env.TRANSPORT_EVIDENCE_DIR) {
    fs.writeFileSync(path.join(process.env.TRANSPORT_EVIDENCE_DIR, `transport-${name}.json`), JSON.stringify(value, null, 2) + '\n');
  }
}

test('real PDFs retain long role/output paths while browser HTML transport stays short and contained', { timeout: 120000 }, async () => {
  const selected = fixture({ long: true });
  const expected = ['Fictional-Path-Resume.pdf', 'Fictional-Path-Cover-Letter.pdf'].map(name => path.join(selected.dir, name));
  try {
    assert.equal(expected[1].length, 245);
    const oldTemp = path.join(selected.dir, '.Fictional-Path-Cover-Letter.pdf.12345.1795307065667.html');
    assert.ok(oldTemp.length > 260);
    let observation;
    try { observation = await observeLoads(() => generatePdfForDirectory(selected.dir, selected.config)); }
    catch (error) {
      evidence('long-path-red-observation', { error: error.message, output_paths: expected, old_temp_length: oldTemp.length, loads: error.observedLoads });
      throw error;
    }
    assert.deepEqual(observation.result, expected);
    assert.equal(observation.loads.length, 2);
    for (const load of observation.loads) {
      assert.equal(path.dirname(load.file), selected.outputRoot);
      assert.ok(load.length < 260);
      assert.equal(load.exists, true);
      assert.equal(new URL(load.url).protocol, 'file:');
    }
    const documents = expected.map(pdfDetails);
    for (const document of documents) {
      assert.ok(document.pages >= 1 && document.pages <= 2);
      assert.ok(document.fonts.length > 0);
    }
    const resumeText = documents[0].text.normalize('NFKC').replace(/\s+/g, ' ');
    for (const phrase of ['Fictional Studio', 'Improved a documented workflow', 'Interviews', 'Bachelor of Design', 'Fictional Accessibility Certificate']) {
      assert.ok(resumeText.includes(phrase), `Resume PDF lost ${phrase}`);
    }
    assert.ok(documents[1].text.normalize('NFKC').replace(/\s+/g, ' ').includes('Transport fixture cover content remains readable at the unchanged output path.'));
    assert.deepEqual(htmlFiles(selected.outputRoot), [path.join(selected.dir, 'resume-rendered.html')]);
    evidence('long-path-green-observation', { output_paths: expected, loads: observation.loads, documents });
  } finally { cleanup(selected.root); }
});

test('real file-origin PDFs preserve spaces, hash signs and Unicode in selected output paths', { timeout: 120000 }, async () => {
  const selected = fixture({ special: true });
  try {
    const observation = await observeLoads(() => generatePdfForDirectory(selected.dir, selected.config));
    assert.deepEqual(observation.result, ['Fictional-Path-Resume.pdf', 'Fictional-Path-Cover-Letter.pdf'].map(name => path.join(selected.dir, name)));
    for (const load of observation.loads) {
      assert.equal(path.dirname(load.file), selected.outputRoot);
      assert.equal(load.exists, true);
      assert.equal(new URL(load.url).hash, '');
      assert.match(load.url, /%20/);
      assert.match(load.url, /%23/);
      assert.match(load.url, /%C3%A9/);
    }
    const documents = observation.result.map(pdfDetails);
    assert.match(documents[0].text.normalize('NFKC'), /Fictional Studio/);
    assert.match(documents[1].text.normalize('NFKC'), /Transport fixture cover content/);
    assert.deepEqual(htmlFiles(selected.outputRoot), [path.join(selected.dir, 'resume-rendered.html')]);
    evidence('encoded-path-green-observation', { output_paths: observation.result, loads: observation.loads, documents });
  } finally { cleanup(selected.root); }
});

test('failed HTML loading cleans up only its created user-layer temporary file', { timeout: 60000 }, async () => {
  const selected = fixture();
  try {
    let observed;
    await assert.rejects(async () => {
      try { await observeLoads(() => generatePdfForDirectory(selected.dir, selected.config), { failLoad: true }); }
      catch (error) { observed = error.observedLoads; throw error; }
    }, /Synthetic failed HTML load/);
    assert.equal(observed.length, 1);
    assert.equal(path.dirname(observed[0].file), selected.outputRoot);
    assert.equal(observed[0].exists, true);
    assert.equal(fs.existsSync(observed[0].file), false);
    assert.deepEqual(htmlFiles(selected.outputRoot), [path.join(selected.dir, 'resume-rendered.html')]);
    evidence('failed-load-cleanup', { loads: observed, owned_temp_removed: true });
  } finally { cleanup(selected.root); }
});

test('exclusive temporary creation neither overwrites nor deletes a pre-existing file', async () => {
  const selected = fixture();
  const originalOpen = fs.openSync;
  const originalUnlink = fs.unlinkSync;
  const deleted = [];
  let existing;
  try {
    fs.openSync = function (file, flags, ...args) {
      if (flags === 'wx' && path.dirname(String(file)) === selected.outputRoot && String(file).endsWith('.html')) {
        existing = String(file);
        const descriptor = originalOpen.call(this, file, 'wx', ...args);
        try { fs.writeFileSync(descriptor, 'PRE-EXISTING SYNTHETIC FILE'); }
        finally { fs.closeSync(descriptor); }
      }
      return originalOpen.call(this, file, flags, ...args);
    };
    fs.unlinkSync = function (file) { deleted.push(String(file)); return originalUnlink.call(this, file); };
    await assert.rejects(() => generatePdfForDirectory(selected.dir, selected.config), { code: 'EEXIST' });
    assert.ok(existing);
    assert.equal(fs.readFileSync(existing, 'utf8'), 'PRE-EXISTING SYNTHETIC FILE');
    assert.deepEqual(deleted, []);
    evidence('exclusive-creation-collision', { file: existing, content_unchanged: true, deletion_attempts: deleted });
  } finally {
    fs.openSync = originalOpen;
    fs.unlinkSync = originalUnlink;
    cleanup(selected.root);
  }
});
