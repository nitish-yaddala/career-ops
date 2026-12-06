#!/usr/bin/env node
import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * Quebec Government Jobs Scanner — Playwright scraper
 *
 * quebecemploi.gouv.qc.ca uses Oracle APEX backend with possible WAF.
 * Also checks cyber.gouv.qc.ca/carrieres (dedicated cybersecurity career portal).
 * Playwright required for JavaScript-rendered content.
 *
 * Usage:
 *   node qc-scan.mjs [--dry-run]
 */

import { chromium } from 'playwright';
import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;
const PIPELINE_PATH = path.join(__dirname, 'data/pipeline.md');
const HISTORY_PATH  = path.join(__dirname, 'data/scan-history.tsv');
const APPS_PATH     = path.join(__dirname, 'data/applications.md');
const SOURCE        = 'qc-gov';
const DRY_RUN       = RUNTIME.args.includes('--dry-run');

// Search terms that work in both English and French contexts
const SEARCH_TERMS = (RUNTIME.source ? RUNTIME.source.resolved.queries : [
  'security engineer',
  'cybersecurity',
  'sécurité informatique',
  'analyste sécurité',
  'information security',
]);

const TARGETS = [
  // Dedicated cybersecurity portal (higher signal-to-noise)
  { url: 'https://cyber.gouv.qc.ca/carrieres', label: 'QC-Cyber' },
  // Main public service jobs portal (English search)
  { url: 'https://www.quebecemploi.gouv.qc.ca/plateforme-emploi?q=cybersecurity', label: 'QC-Emploi' },
  { url: 'https://www.quebecemploi.gouv.qc.ca/plateforme-emploi?q=security+engineer', label: 'QC-Emploi' },
];

const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'security engineer', 'security analyst', 'security architect', 'security specialist',
    'security consultant', 'security researcher', 'security developer', 'security officer',
    'cybersecurity', 'cyber security', 'appsec', 'application security',
    'penetration', 'pentest', 'devsecops', 'information security',
    'network security', 'cloud security', 'vulnerability', 'soc analyst',
    'threat intelligence', 'forensic', 'incident response', 'it security',
    'data security', 'privacy officer', 'privacy analyst', 'compliance analyst',
    // French terms
    'ingénieur sécurité', 'analyste sécurité', 'sécurité informatique',
    'cybersécurité', 'sécurité des systèmes', 'sécurité réseau',
  ],
  negative: [
    'junior', 'intern', 'physical security', 'security guard', 'security attendant',
    'manager', 'director', 'vp', 'head of', 'vice president',
    'correctional', 'court', 'patrol', 'social worker', 'child', 'youth',
    'custodian', 'food security', 'agent de sécurité', 'gardien',
  ],
});

function passesFilter(title, company = "") {
  if (RUNTIME.source) return sourceMatches(RUNTIME, title, company);
  const t = title.toLowerCase();
  return TITLE_FILTER.positive.some(k => t.includes(k)) &&
        !TITLE_FILTER.negative.some(k => t.includes(k));
}

function loadSeen() {
  const seen = new Set();
  for (const fp of [HISTORY_PATH, PIPELINE_PATH, APPS_PATH]) {
    if (!fs.existsSync(fp)) continue;
    for (const line of fs.readFileSync(fp, 'utf8').split('\n')) {
      const m = line.match(/https?:\/\/[^\s|<\t]+/);
      if (m) seen.add(m[0].trim());
    }
  }
  return seen;
}

async function scrapeTarget(page, targetUrl) {
  await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(3000);

  return page.evaluate(() => {
    const results = [];
    const seen    = new Set();
    const selectors = [
      'a[href*="poste"]', 'a[href*="job"]', 'a[href*="career"]', 'a[href*="emploi"]',
      '.job-title a', '.position-title a', '.poste-title a',
      'h2 a', 'h3 a', 'h4 a',
    ];
    for (const sel of selectors) {
      for (const link of Array.from(document.querySelectorAll(sel))) {
        const href  = link.href || '';
        const title = link.textContent?.trim() || '';
        if (!href || !title || title.length < 4 || title.length > 150) continue;
        if (seen.has(href)) continue;
        if (link.closest('nav, header, footer')) continue;
        seen.add(href);
        results.push({ title, url: href, location: 'Quebec' });
      }
      if (results.length > 2) break;
    }
    return results;
  });
}

async function main() {
  const today     = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log('Quebec Government Jobs Scanner --', today);
  if (DRY_RUN) console.log('(DRY RUN)');

  const seen        = loadSeen();
  const seenThisRun = new Set();
  const allNew      = [];
  const historyRows = [];
  let totalFetched  = 0, dupCount = 0, titleSkip = 0, errors = 0;

  let browser;
  try {
    browser = await sourceBrowser(RUNTIME,chromium).launch({ headless: true });
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      locale: 'en-CA',
    });
    const page = await context.newPage();

    for (const target of TARGETS) {
      let jobs;
      try {
        jobs = await scrapeTarget(page, target.url);
      } catch (err) {
        console.error('  ERROR [' + target.label + ']: ' + err.message);
        recordSourceFailure(RUNTIME,'source operation',err);
      errors++;
        continue;
      }

      totalFetched += jobs.length;

      for (const job of jobs) {
        if (seen.has(job.url) || seenThisRun.has(job.url)) { dupCount++; continue; }
        if (!passesFilter(job.title, job.company)) {
          titleSkip++;
          historyRows.push([job.url, job.title, target.label, job.location, today, SOURCE + '-title_skip', scannedAt].join('\t'));
          continue;
        }
        seen.add(job.url);
        seenThisRun.add(job.url);
        allNew.push({ ...job, label: target.label });
        historyRows.push([job.url, job.title, target.label, job.location, today, SOURCE, scannedAt].join('\t'));
      }

      await page.waitForTimeout(1500);
    }
  } catch (err) {
    console.error('Browser error:', err.message);
    errors++;
  } finally {
    if (browser) await browser.close();
  }

  console.log('');
  console.log('Quebec Scan Complete --', today);
  console.log('Total results:  ' + totalFetched);
  console.log('New roles:      ' + allNew.length);
  console.log('Duplicates:     ' + dupCount);
  console.log('Title-filtered: ' + titleSkip);
  console.log('Errors:         ' + errors);

  if (allNew.length > 0) {
    console.log('\nNew roles:');
    allNew.forEach(j => console.log('  ' + j.title.padEnd(50).slice(0, 50) + ' | ' + j.location));
  }

  if (DRY_RUN) { console.log('\n(DRY RUN — pipeline.md not updated)'); return; }

  if (allNew.length > 0) {
    let append = '\n\n# Pipeline — Quebec Government Jobs Scan ' + today + '\n\n';
    for (const j of allNew) {
      append += '- [ ] ' + j.url + '  <!-- ' + j.title + ' | Quebec | ' + (j.label || 'QC-Gov') + ' | ' + today + ' -->\n';
    }
    fs.appendFileSync(PIPELINE_PATH, append);
    console.log('\nWritten ' + allNew.length + ' roles to pipeline.md');
  }

  if (historyRows.length > 0) {
    const needsHeader = !fs.existsSync(HISTORY_PATH) || fs.readFileSync(HISTORY_PATH, 'utf8').trim() === '';
    fs.appendFileSync(HISTORY_PATH, '\n' + (needsHeader ? 'url\ttitle\tcompany\tlocation\tpostedDate\tsource\tscannedAt\n' : '') + historyRows.join('\n'));
  }
}

main().catch(error => {recordSourceFailure(RUNTIME,'scanner',error);throw error;}).catch(err => { console.error('Fatal:', err); process.exit(1); });
