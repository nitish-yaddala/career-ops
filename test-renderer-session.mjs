import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { EventEmitter } from 'node:events';
import { generatePdfForDirectory } from './generate-html-pdf.mjs';
import { verifyVisualDirectory, getPageCount } from './verify-visual.mjs';
import { loadCandidateConfig } from './lib/candidate-config.mjs';

const RESUME = '# Fictional Renderer\n\n**Product Designer | Remote**\nrenderer@example.test\n\n## Summary\nFictional designer delivering documented outcomes.\n\n## Professional Experience\n### Fictional Studio | Remote\n*Product Designer | 2020 - Present*\n- Improved a documented workflow through user research.\n\n## Skills\nResearch: Interviews | Design: Prototyping\n\n## Education\n### Fictional College\n*Bachelor of Design*\n\n## Certifications\n- Fictional Accessibility Certificate\n';
const COVER = '# Fictional Renderer\n\n**Product Designer | Remote**\nrenderer@example.test\n\nJanuary 2, 2026\n\nHiring Team\nFictional Studio\n\nDear Hiring Team,\n\nRenderer fixture cover content remains readable at the unchanged output path.\n\nFictional Renderer\n';

function fixture({ pdf = true, cover = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'career-renderer-session-'));
  const dir = path.join(root, 'output', 'Fictional Studio', 'Product Designer');
  fs.mkdirSync(path.join(root, 'config'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, 'config/profile.yml'), 'candidate:\n  full_name: Fictional Renderer\n  email: renderer@example.test\n  location: Remote\ntarget_roles:\n  primary: [Product Designer]\nlocation:\n  country: United States\n');
  fs.writeFileSync(path.join(root, 'config/documents.yml'), `schema_version: 1\npaths:\n  output_root: output\n  staging_root: output/staging\n  interview_root: interview-prep\nartifacts:\n  pdf: ${pdf}\n  docx: false\n  cover_letter: ${cover}\nevidence:\n  enabled: false\n  title: Selected Work\n  source_path: article-digest.md\npresentation:\n  header_location: candidate\n`);
  fs.writeFileSync(path.join(root, 'cv.md'), RESUME);
  fs.writeFileSync(path.join(dir, 'resume.md'), RESUME);
  fs.writeFileSync(path.join(dir, 'cover-letter.md'), COVER);
  return { root, dir, config: { ...loadCandidateConfig(root, { requireCv: true }), role_type: 'FULL_TIME' } };
}
function cleanup(root) {
  assert.equal(path.dirname(root), os.tmpdir());
  assert.ok(path.basename(root).startsWith('career-renderer-session-'));
  fs.rmSync(root, { recursive: true, force: true });
}
function evidence(name, value) {
  if (process.env.RENDERER_EVIDENCE_DIR) fs.writeFileSync(path.join(process.env.RENDERER_EVIDENCE_DIR, `renderer-${name}.json`), JSON.stringify(value, null, 2) + '\n');
}
async function observeRealBrowsers(action) {
  const counts = { launches: 0, closes: 0, contexts: 0, context_closes: 0 };
  const launch = chromium.launch;
  chromium.launch = async function (...args) {
    counts.launches++;
    const browser = await launch.apply(this, args);
    const close = browser.close;
    browser.close = async function (...args) { counts.closes++; return close.apply(this, args); };
    const newContext = browser.newContext;
    browser.newContext = async function (...args) {
      counts.contexts++;
      const context = await newContext.apply(this, args);
      const close = context.close;
      context.close = async function (...args) { counts.context_closes++; return close.apply(this, args); };
      return context;
    };
    return browser;
  };
  try { await action(counts); return counts; }
  finally { chromium.launch = launch; }
}

// Catches a renderer that launches once per document or leaks a browser.
test('standalone render and visual verification own and close their browser sessions', { timeout: 120000 }, async () => {
  const selected = fixture();
  try {
    const counts = await observeRealBrowsers(async () => {
      const generated = await generatePdfForDirectory(selected.dir, selected.config);
      assert.equal(generated.length, 2);
      assert.equal(await verifyVisualDirectory(selected.dir, selected.config), 0);
    });
    evidence('standalone-lifecycle', counts);
    assert.equal(counts.launches, 2);
    assert.equal(counts.closes, 2);
    assert.equal(counts.contexts, 3);
    assert.equal(counts.context_closes, 3);
  } finally { cleanup(selected.root); }
});


async function sessionFor(root) {
  const { createRendererSession } = await import('./lib/renderer-session.mjs');
  return createRendererSession(root);
}
async function withMockChromium(control, action) {
  const counts = { launches: 0, closes: 0, contexts: 0, context_closes: 0, pages: 0 };
  const browsers = [];
  const launch = chromium.launch;
  chromium.launch = async () => {
    counts.launches++;
    if (control.launchError) throw control.launchError;
    let connected = true;
    const browser = new EventEmitter();
    Object.assign(browser, {
      isConnected() { return connected; },
      async newContext() {
        counts.contexts++;
        if (!browser.isConnected()) throw new Error('Synthetic disconnected browser');
        if (control.contextError) throw control.contextError;
        return {
          async newPage() {
            counts.pages++;
            if (control.pageError) throw control.pageError;
            return { marker: counts.pages };
          },
          async close() { counts.context_closes++; if (control.contextCloseError) throw control.contextCloseError; },
        };
      },
      async close() {
        counts.closes++;
        connected = false;
        browser.emit('disconnected');
        if (control.closeError) throw control.closeError;
      },
    });
    browsers.push(browser);
    return browser;
  };
  try { return await action(counts, browsers); }
  finally { chromium.launch = launch; }
}

test('borrowed session renders both real PDFs and verifies with one browser and three contexts', { timeout: 120000 }, async () => {
  const selected = fixture();
  const session = await sessionFor(selected.root);
  try {
    const counts = await observeRealBrowsers(async counts => {
      try {
        const generated = await generatePdfForDirectory(selected.dir, selected.config, { rendererSession: session });
        assert.deepEqual(generated.map(file => path.basename(file)), ['Fictional-Renderer-Resume.pdf', 'Fictional-Renderer-Cover-Letter.pdf']);
        for (const file of generated) {
          assert.equal(getPageCount(file), 1);
          assert.match(fs.readFileSync(file).toString('latin1'), /\/Font/);
        }
        assert.equal(await verifyVisualDirectory(selected.dir, selected.config, { rendererSession: session }), 0);
        assert.equal(counts.closes, 0, 'borrowers must not close the browser');
        assert.deepEqual(fs.readdirSync(selected.config.paths.output_root).filter(name => name.endsWith('.html')), []);
      } finally { await session.close(); }
    });
    assert.deepEqual(counts, { launches: 1, closes: 1, contexts: 3, context_closes: 3 });
    evidence('borrowed-real-quality', { ...counts, visual_failures: 0, pdf_pages: [1, 1], font_resources_present: true });
  } finally { await session.close(); cleanup(selected.root); }
});

test('fresh real contexts isolate cookies and viewport between documents', { timeout: 60000 }, async () => {
  const selected = fixture();
  const session = await sessionFor(selected.root);
  try {
    await session.withPage(selected.config, async page => {
      await page.context().addCookies([{ name: 'candidate-private-state', value: 'first-document', domain: 'example.test', path: '/' }]);
      await page.setViewportSize({ width: 700, height: 1100 });
    });
    await session.withPage(selected.config, async page => {
      assert.deepEqual(await page.context().cookies(), []);
      assert.deepEqual(page.viewportSize(), { width: 1280, height: 720 });
    });
  } finally { await session.close(); cleanup(selected.root); }
});

test('unused and PDF-disabled sessions launch no browser', async () => {
  const selected = fixture({ pdf: false, cover: false });
  const session = await sessionFor(selected.root);
  try {
    await withMockChromium({}, async counts => {
      await assert.rejects(() => generatePdfForDirectory(selected.dir, selected.config, { rendererSession: session }), /disabled/);
      await assert.rejects(() => verifyVisualDirectory(selected.dir, selected.config, { rendererSession: session }), /disabled/);
      await session.close();
      await session.close();
      assert.equal(counts.launches, 0);
    });
  } finally { await session.close(); cleanup(selected.root); }
});

test('foreign profiles and unconfigured output roots are rejected before artifact effects', async () => {
  const selected = fixture();
  const foreign = fixture();
  const session = await sessionFor(selected.root);
  try {
    await withMockChromium({}, async counts => {
      await assert.rejects(() => generatePdfForDirectory(foreign.dir, foreign.config, { rendererSession: session }), /workspace/i);
      await assert.rejects(() => verifyVisualDirectory(foreign.dir, foreign.config, { rendererSession: session }), /workspace/i);
      assert.equal(fs.existsSync(path.join(foreign.dir, 'resume-rendered.html')), false);
      await assert.rejects(() => session.withPage({ ...selected.config, paths: { ...selected.config.paths, output_root: selected.root } }, () => {}), /output/i);
      assert.equal(counts.launches, 0);
    });
  } finally { await session.close(); cleanup(selected.root); cleanup(foreign.root); }
});

test('callback and page-creation failures close only their fresh contexts', async () => {
  const selected = fixture();
  try {
    await withMockChromium({}, async counts => {
      const session = await sessionFor(selected.root);
      try {
        await assert.rejects(() => session.withPage(selected.config, () => { throw new Error('Synthetic callback failure'); }), /Synthetic callback failure/);
        assert.equal(counts.context_closes, 1);
        assert.equal(await session.withPage(selected.config, page => page.marker), 2);
      } finally { await session.close(); }
      assert.deepEqual(counts, { launches: 1, closes: 1, contexts: 2, context_closes: 2, pages: 2 });
    });
    await withMockChromium({ pageError: new Error('Synthetic page failure') }, async counts => {
      const session = await sessionFor(selected.root);
      try { await assert.rejects(() => session.withPage(selected.config, () => {}), /Synthetic page failure/); }
      finally { await session.close(); }
      assert.equal(counts.context_closes, 1);
      assert.equal(counts.closes, 1);
    });
  } finally { cleanup(selected.root); }
});

test('cleanup failures remain visible and close is idempotent after rejection', async () => {
  const selected = fixture();
  try {
    await withMockChromium({ contextCloseError: new Error('Synthetic context cleanup failure'), closeError: new Error('Synthetic browser cleanup failure') }, async counts => {
      const session = await sessionFor(selected.root);
      await assert.rejects(() => session.withPage(selected.config, () => 'rendered'), /Synthetic context cleanup failure/);
      await assert.rejects(() => session.withPage(selected.config, () => { throw new Error('Synthetic primary failure'); }), error => {
        assert.ok(error instanceof AggregateError);
        assert.match(error.errors[0].message, /Synthetic primary failure/);
        assert.match(error.errors[1].message, /Synthetic context cleanup failure/);
        return true;
      });
      const closed = session.close();
      assert.equal(session.close(), closed);
      await assert.rejects(closed, /Synthetic browser cleanup failure/);
      await assert.rejects(() => session.withPage(selected.config, () => {}), /closed/i);
      assert.equal(counts.closes, 1);
    });
  } finally { cleanup(selected.root); }
});

test('close drains current work and refuses further pages', async () => {
  const selected = fixture();
  try {
    await withMockChromium({}, async counts => {
      const session = await sessionFor(selected.root);
      let finish;
      let entered;
      const started = new Promise(resolve => { entered = resolve; });
      const blocked = new Promise(resolve => { finish = resolve; });
      const pending = session.withPage(selected.config, async () => { entered(); await blocked; return 'finished'; });
      await started;
      const closed = session.close();
      assert.equal(counts.closes, 0);
      await assert.rejects(() => session.withPage(selected.config, () => {}), /closed/i);
      finish();
      assert.equal(await pending, 'finished');
      await closed;
      assert.equal(counts.context_closes, 1);
      assert.equal(counts.closes, 1);
    });
  } finally { cleanup(selected.root); }
});

test('launch failure cleans the exclusive temporary HTML and owned session', async () => {
  const selected = fixture();
  const originalOpen = fs.openSync;
  const temporaries = [];
  fs.openSync = function (file, flags, mode) {
    const descriptor = originalOpen.call(this, file, flags, mode);
    if (flags === 'wx' && String(file).endsWith('.html')) temporaries.push({ file: String(file), mode });
    return descriptor;
  };
  try {
    await withMockChromium({ launchError: new Error('Synthetic launch failure') }, async counts => {
      await assert.rejects(() => generatePdfForDirectory(selected.dir, selected.config), /Synthetic launch failure/);
      assert.equal(counts.launches, 1);
      assert.equal(counts.contexts, 0);
      assert.equal(temporaries.length, 1);
      assert.equal(temporaries[0].mode, 0o600);
      assert.equal(path.dirname(temporaries[0].file), selected.config.paths.output_root);
      assert.equal(fs.existsSync(temporaries[0].file), false);
    });
  } finally { fs.openSync = originalOpen; cleanup(selected.root); }
});


test('falsy callback rejection remains a failure and releases its context', async () => {
  const selected = fixture();
  try {
    await withMockChromium({}, async counts => {
      const session = await sessionFor(selected.root);
      try {
        await assert.rejects(() => session.withPage(selected.config, () => Promise.reject(null)), error => error === null);
        assert.equal(counts.context_closes, 1);
      } finally { await session.close(); }
    });
  } finally { cleanup(selected.root); }
});

test('concurrent operations share one browser and own separate contexts', async () => {
  const selected = fixture();
  try {
    await withMockChromium({}, async counts => {
      const session = await sessionFor(selected.root);
      try {
        const pages = await Promise.all([
          session.withPage(selected.config, page => page.marker),
          session.withPage(selected.config, page => page.marker),
        ]);
        assert.deepEqual(pages, [1, 2]);
        assert.equal(counts.launches, 1);
        assert.equal(counts.context_closes, 2);
      } finally { await session.close(); }
    });
  } finally { cleanup(selected.root); }
});


test('recovery starts a new browser only on the operation after a rejected launch', async () => {
  const selected = fixture();
  const control = { launchError: new Error('Synthetic first launch failure') };
  try {
    await withMockChromium(control, async counts => {
      const session = await sessionFor(selected.root);
      try {
        await assert.rejects(() => session.withPage(selected.config, () => 'must not run'), /Synthetic first launch failure/);
        assert.equal(counts.launches, 1, 'the failed operation must not retry its launch');
        delete control.launchError;
        assert.equal(await session.withPage(selected.config, () => 'next role completed'), 'next role completed');
        assert.equal(counts.launches, 2);
      } finally { await session.close(); }
      assert.equal(counts.closes, 1);
      assert.equal(counts.context_closes, 1);
    });
  } finally { cleanup(selected.root); }
});

test('recovery replaces a disconnected browser after its failed role and closes every launch', async () => {
  const selected = fixture();
  try {
    await withMockChromium({}, async (counts, browsers) => {
      const session = await sessionFor(selected.root);
      try {
        await assert.rejects(() => session.withPage(selected.config, () => {
          browsers[0].isConnected = () => false;
          browsers[0].emit('disconnected');
          throw new Error('Synthetic role lost its browser');
        }), /Synthetic role lost its browser/);
        assert.equal(counts.launches, 1, 'the failed role must remain failed without retry');
        assert.equal(await session.withPage(selected.config, () => 'independent role completed'), 'independent role completed');
        assert.equal(await session.withPage(selected.config, () => 'same replacement reused'), 'same replacement reused');
        assert.equal(counts.launches, 2);
      } finally { await session.close(); }
      assert.equal(counts.closes, 2, 'all successful launches must receive cleanup');
      assert.equal(counts.context_closes, 3);
    });
  } finally { cleanup(selected.root); }
});

test('recovery checks an idle browser connection when no disconnect event arrives', async () => {
  const selected = fixture();
  try {
    await withMockChromium({}, async (counts, browsers) => {
      const session = await sessionFor(selected.root);
      try {
        assert.equal(await session.withPage(selected.config, () => 'first role completed'), 'first role completed');
        browsers[0].isConnected = () => false;
        assert.equal(await session.withPage(selected.config, () => 'next role completed'), 'next role completed');
        assert.equal(counts.launches, 2);
      } finally { await session.close(); }
      assert.equal(counts.closes, 2);
    });
  } finally { cleanup(selected.root); }
});

test('recovery shares one replacement launch across concurrent next operations', async () => {
  const selected = fixture();
  const control = { launchError: new Error('Synthetic initial launch failure') };
  try {
    await withMockChromium(control, async counts => {
      const session = await sessionFor(selected.root);
      try {
        const failed = await Promise.allSettled([
          session.withPage(selected.config, () => 'first'),
          session.withPage(selected.config, () => 'second'),
        ]);
        assert.deepEqual(failed.map(result => result.status), ['rejected', 'rejected']);
        assert.equal(counts.launches, 1);
        delete control.launchError;
        assert.deepEqual(await Promise.all([
          session.withPage(selected.config, page => page.marker),
          session.withPage(selected.config, page => page.marker),
        ]), [1, 2]);
        assert.equal(counts.launches, 2);
      } finally { await session.close(); }
      assert.equal(counts.closes, 1);
    });
  } finally { cleanup(selected.root); }
});

test('recovery cleanup attempts every launched browser and keeps all close errors visible', async () => {
  const selected = fixture();
  const control = {};
  try {
    await withMockChromium(control, async (counts, browsers) => {
      const session = await sessionFor(selected.root);
      try {
        await session.withPage(selected.config, () => 'first role');
        browsers[0].isConnected = () => false;
        browsers[0].emit('disconnected');
        await session.withPage(selected.config, () => 'next role');
        control.closeError = new Error('Synthetic recovered browser cleanup failure');
        browsers[0].close = () => { counts.closes++; throw control.closeError; };
        const closed = session.close();
        assert.equal(session.close(), closed);
        await assert.rejects(closed, error => {
          assert.ok(error instanceof AggregateError);
          assert.equal(error.errors.length, 2);
          assert.ok(error.errors.every(item => item.message === 'Synthetic recovered browser cleanup failure'));
          return true;
        });
        assert.equal(counts.closes, 2);
        await assert.rejects(() => session.withPage(selected.config, () => {}), /closed/i);
      } finally { await session.close().catch(() => {}); }
    });
  } finally { cleanup(selected.root); }
});

// Two sequential browser shutdowns need the same allowance as standalone render
// plus verify on this Windows host; the recovery assertions stay unchanged.
test('recovery after a real browser disconnect creates a fresh usable context', { timeout: 120000 }, async () => {
  const selected = fixture();
  const session = await sessionFor(selected.root);
  try {
    const counts = await observeRealBrowsers(async () => {
      try {
        const browser = await session.withPage(selected.config, page => page.context().browser());
        await browser.close();
        assert.equal(browser.isConnected(), false);
        await session.withPage(selected.config, async page => {
          await page.setContent('<p>Recovered renderer remains usable.</p>');
          assert.equal(await page.textContent('p'), 'Recovered renderer remains usable.');
          assert.deepEqual(await page.context().cookies(), []);
          assert.deepEqual(page.viewportSize(), { width: 1280, height: 720 });
        });
      } finally { await session.close(); }
    });
    assert.equal(counts.launches, 2);
    assert.equal(counts.contexts, 2);
    assert.equal(counts.context_closes, 2);
    assert.equal(counts.closes, 3, 'explicit disconnection plus session cleanup of both launches');
    evidence('recovery-real-disconnect', counts);
  } finally { await session.close(); cleanup(selected.root); }
});
