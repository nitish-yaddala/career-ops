#!/usr/bin/env node
import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment, windowsChildEnvironment } from './lib/runtime-context.mjs';
/**
 * Ontario Public Service Jobs Scanner — Playwright with Windows Chrome
 *
 * Ontario OPS (gojobs.gov.on.ca) uses Radware WAF that blocks headless Chromium.
 * Uses the user's installed Windows Chrome with stealth flags (no webdriver detection).
 * Relaunch via Windows node.exe when running under WSL.
 *
 * Strategy: submit the blank search form to get all active OPS jobs, paginate,
 * then filter by title — the site doesn't support keyword search via URL params.
 *
 * Usage:
 *   node ontario-scan.mjs [--dry-run]
 */

import { chromium } from 'playwright';
import { spawnSync } from 'child_process';
import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  JOB_SCAN_ENVIRONMENT_KEYS,
  safeChildEnvironment,
} from './lib/safe-child-environment.mjs';

// WSL self-relaunch guard (matches hiringcafe-scan.mjs pattern)
const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

if (process.platform === 'linux' && !process.env.ON_WINDOWS_NODE) {
  windowsChildEnvironment(RUNTIME);
  const test = spawnSync('node.exe', ['--version'], {
    encoding: 'utf8',
    env: childEnvironment(RUNTIME),
  });
  if (test.status === 0) {
    const scriptWin = process.argv[1].replace(/^\/mnt\/([a-z])\//, (_, d) => `${d.toUpperCase()}:\\`).replace(/\//g, '\\');
    const cwdWin    = RUNTIME.workspaceRoot.replace(/^\/mnt\/([a-z])\//, (_, d) => `${d.toUpperCase()}:\\`).replace(/\//g, '\\');
    const result = spawnSync('node.exe', [scriptWin, ...RUNTIME.args], {
      stdio: 'inherit',
      env: windowsChildEnvironment(RUNTIME, 
        { ON_WINDOWS_NODE: '1' },
        JOB_SCAN_ENVIRONMENT_KEYS,
      ),
      cwd: cwdWin,
    });
    if(result.error)recordSourceFailure(RUNTIME,'Windows browser relaunch',result.error);
    else if(RUNTIME.outcomes)RUNTIME.outcomes.state.emitted=true;
    process.exit(result.status ?? 1);
  }
}

const CHROME_EXE = process.platform === 'win32'
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe';

const __dirname = RUNTIME.workspaceRoot;
const PIPELINE_PATH = path.join(__dirname, 'data/pipeline.md');
const HISTORY_PATH  = path.join(__dirname, 'data/scan-history.tsv');
const APPS_PATH     = path.join(__dirname, 'data/applications.md');
const SOURCE        = 'ontario-gov';
const DRY_RUN       = RUNTIME.args.includes('--dry-run');

const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'security engineer', 'security analyst', 'security architect', 'security specialist',
    'security consultant', 'security researcher', 'security developer', 'security officer',
    'cybersecurity', 'cyber security', 'appsec', 'application security',
    'penetration', 'pentest', 'devsecops', 'information security',
    'network security', 'cloud security', 'vulnerability', 'soc analyst',
    'threat intelligence', 'forensic', 'incident response', 'it security',
    'data security', 'privacy officer', 'privacy analyst', 'compliance analyst',
  ],
  negative: [
    'junior', 'intern', 'physical security', 'security guard', 'security attendant',
    'manager', 'director', 'vp', 'head of', 'vice president',
    'correctional', 'court', 'patrol', 'social worker', 'child', 'youth',
    'custodian', 'food security',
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

// Extract all Preview.aspx job links from current page
async function extractJobsFromPage(page) {
  return page.evaluate(() => {
    const results = [];
    const seen    = new Set();
    for (const link of document.querySelectorAll('a[href*="Preview.aspx"]')) {
      const href  = link.href || '';
      const title = link.textContent?.trim() || '';
      if (!title || title.length < 5 || !href) continue;
      if (link.closest('nav, header, footer')) continue;
      if (seen.has(href)) continue;
      seen.add(href);
      results.push({ title, url: href });
    }
    return results;
  });
}

async function scrapeAllOntarioJobs(page) {
  await page.goto('https://www.gojobs.gov.on.ca/Search.aspx', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(2000);

  const pageTitle = await page.title();
  if (pageTitle.toLowerCase().includes('radware') || pageTitle.toLowerCase().includes('captcha')) {
    throw new Error('RADWARE_BLOCK: IP blocked by Radware WAF — try again later or from a different network');
  }

  // Wait for any loading overlays to clear before clicking
  await page.waitForFunction(() => {
    const overlays = document.querySelectorAll('[class*="overlay"i], [class*="loading"i], [class*="spinner"i], [id*="loading"i]');
    return [...overlays].every(el => {
      const s = window.getComputedStyle(el);
      return s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0;
    });
  }, { timeout: 10000 }).catch(() => {}); // non-fatal — proceed even if check times out

  // Submit blank form to get all active jobs
  const btn = await page.$('input[type="submit"], button[type="submit"]');
  if (!btn) throw new Error('Search submit button not found on Search.aspx');
  try {
    await btn.click({ timeout: 5000 });
  } catch {
    // Overlay still intercepting — force-click via JS to bypass
    await page.evaluate(el => el.click(), btn);
  }
  await page.waitForTimeout(3000);

  const allJobs  = [];
  let   pageNum  = 1;
  const MAX_PAGES = 20;

  while (pageNum <= MAX_PAGES) {
    const jobs = await extractJobsFromPage(page);
    if (jobs.length === 0) break;
    allJobs.push(...jobs);

    // Look for "Next" pagination link
    const nextLink = await page.$('a:has-text("Next"), a[title="Next Page"], a[aria-label="Next"]');
    if (!nextLink) break;
    await nextLink.click();
    await page.waitForTimeout(2000);
    pageNum++;
  }

  return allJobs.map(j => ({ ...j, location: 'Ontario' }));
}

async function main() {
  const today     = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log('Ontario Public Service Jobs Scanner --', today);
  if (DRY_RUN) console.log('(DRY RUN)');

  const seen        = loadSeen();
  const seenThisRun = new Set();
  const allNew      = [];
  const historyRows = [];
  let totalFetched  = 0, dupCount = 0, titleSkip = 0, errors = 0;

  let browser;
  try {
    browser = await sourceBrowser(RUNTIME,chromium).launch({
      headless: false,
      executablePath: CHROME_EXE,
      args: [
        '--window-size=1280,800',
        '--disable-blink-features=AutomationControlled',
      ],
      ignoreDefaultArgs: ['--enable-automation'],
    });
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36',
      locale: 'en-CA',
    });
    await context.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => undefined }); });
    const page = await context.newPage();

    let jobs;
    try {
      jobs = await scrapeAllOntarioJobs(page);
    } catch (err) {
      console.error('  ERROR:', err.message);
      recordSourceFailure(RUNTIME,'source operation',err);
      errors++;
      jobs = [];
    }

    totalFetched = jobs.length;

    for (const job of jobs) {
      if (seen.has(job.url) || seenThisRun.has(job.url)) { dupCount++; continue; }
      if (!passesFilter(job.title, job.company)) {
        titleSkip++;
        historyRows.push([job.url, job.title, 'ON-Gov', job.location, today, SOURCE + '-title_skip', scannedAt].join('\t'));
        continue;
      }
      seen.add(job.url);
      seenThisRun.add(job.url);
      allNew.push(job);
      historyRows.push([job.url, job.title, 'ON-Gov', job.location, today, SOURCE, scannedAt].join('\t'));
    }
  } catch (err) {
    console.error('Browser error:', err.message);
    errors++;
  } finally {
    if (browser) await browser.close();
  }

  console.log('');
  console.log('Ontario Scan Complete --', today);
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
    let append = '\n\n# Pipeline — Ontario Public Service Jobs Scan ' + today + '\n\n';
    for (const j of allNew) {
      append += '- [ ] ' + j.url + '  <!-- ' + j.title + ' | Ontario | OPS | ' + today + ' -->\n';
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
