import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment, windowsChildEnvironment } from './lib/runtime-context.mjs';
/**
 * AllegisCyber Portfolio Scanner — careers.allegiscyber.com (Getro-powered)
 *
 * Getro REST API returns 403 — must use Playwright + real Windows Chrome.
 * Portfolio includes Dragos, Synack, Interos, Vicarius, and ~30 other cybersecurity companies.
 * URL pattern: /companies/{slug}/jobs/{id}-{title-slug}#content
 * Individual job links redirect to each company's own ATS.
 *
 * Usage:
 *   node allegiscyber-scan.mjs
 *   node allegiscyber-scan.mjs --dry-run
 *
 * WSL note: auto-relaunches via node.exe so Playwright can reach Windows Chrome.
 */

import { spawnSync } from 'child_process';
import fs from 'fs';
import { appendScanHistory } from './lib/scan-history.mjs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  JOB_SCAN_ENVIRONMENT_KEYS,
  safeChildEnvironment,
} from './lib/safe-child-environment.mjs';

// ── WSL self-relaunch ─────────────────────────────────────────────────────────
const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

if (process.platform === 'linux' && !process.env.ALLEGIS_WINDOWS_NODE) {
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
        { ALLEGIS_WINDOWS_NODE: '1' },
        JOB_SCAN_ENVIRONMENT_KEYS,
      ),
      cwd: cwdWin,
    });
    if(result.error)recordSourceFailure(RUNTIME,'Windows browser relaunch',result.error);
    else if(RUNTIME.outcomes)RUNTIME.outcomes.state.emitted=true;
    process.exit(result.status ?? 1);
  }
}

const __dirname = RUNTIME.workspaceRoot;

const SOURCE     = 'allegiscyber';
const BASE_URL   = 'https://careers.allegiscyber.com';
const DRY_RUN    = RUNTIME.args.includes('--dry-run');
const CHROME_EXE = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const PIPELINE_PATH     = path.join(__dirname, 'data/pipeline.md');
const HISTORY_PATH      = path.join(__dirname, 'data/scan-history.tsv');
const APPS_PATH         = path.join(__dirname, 'data/applications.md');
const FINGERPRINTS_PATH = path.join(__dirname, 'data/job-fingerprints.md');

const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'security engineer', 'application security', 'appsec', 'product security',
    'penetration tester', 'pentester', 'red team', 'offensive security',
    'security researcher', 'security consultant', 'cloud security',
    'devsecops', 'detection engineer', 'threat engineer', 'incident response',
    'dfir', 'digital forensics', 'vulnerability', 'trust and safety',
    'malware', 'threat hunt', 'security analyst', 'security operations',
  ],
  negative: [
    'junior', 'intern', 'embedded', 'firmware', 'physical security',
    'security guard', 'loss prevention', 'ts/sci', 'top secret',
    'active clearance', 'salesforce', 'account executive', 'account manager',
    'sales', 'marketing', 'business development', 'customer success',
  ],
  negative_seniority: [
    'staff ', 'principal ', 'director', 'head of', ' vp ', 'vp of',
  ],
});

function passesFilter(title, company = "") {
  if (RUNTIME.source) return sourceMatches(RUNTIME, title, company);
  const t = title.toLowerCase();
  if (!TITLE_FILTER.positive.some(k => t.includes(k))) return false;
  if (TITLE_FILTER.negative.some(k => t.includes(k))) return false;
  if (TITLE_FILTER.negative_seniority.some(k => t.includes(k))) return false;
  return true;
}

function normalizeUrl(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    return u.toString().replace(/\/$/, '');
  } catch { return url; }
}

function loadSeen() {
  const seen = new Set();
  for (const fp of [HISTORY_PATH, PIPELINE_PATH, APPS_PATH, FINGERPRINTS_PATH]) {
    if (!fs.existsSync(fp)) continue;
    for (const line of fs.readFileSync(fp, 'utf8').split('\n')) {
      const matches = line.match(/https?:\/\/[^\s|)\]"<,]+/g);
      if (matches) matches.forEach(u => seen.add(normalizeUrl(u)));
    }
  }
  return seen;
}

async function scrapeWithPlaywright() {
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.log('  playwright not installed — run: npm install playwright');
    return null;
  }

  let browser;
  try {
    browser = await sourceBrowser(RUNTIME,chromium).launch({
      executablePath: CHROME_EXE,
      headless: false,
      args: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
    });
  } catch (err) {
    console.log(`  Chrome launch failed: ${err.message}`);
    return null;
  }

  const jobs = [];

  try {
    const ctx  = await browser.newContext();
    const page = await ctx.newPage();

    // Intercept Getro API responses if they become available
    const capturedItems = [];
    page.on('response', async (res) => {
      const url = res.url();
      if (!url.includes('getro.com') && !url.includes('allegiscyber.com/api')) return;
      try {
        const ct = res.headers()['content-type'] ?? '';
        if (!ct.includes('json')) return;
        const data = await res.json();
        const arr = data.jobs ?? data.data ?? data.results ?? data.items
                 ?? (Array.isArray(data) ? data : null);
        if (arr?.length > 0) {
          console.log(`  Intercepted API: ${url} → ${arr.length} items`);
          capturedItems.push(...arr);
        }
      } catch { /* skip */ }
    });

    console.log(`  Navigating to ${BASE_URL}/jobs?query=security...`);
    await page.goto(`${BASE_URL}/jobs?query=security`, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});

    // Wait for CF/JS challenge
    for (let i = 0; i < 15; i++) {
      const title = await page.title();
      if (!title.toLowerCase().includes('just a moment')) break;
      console.log(`  Waiting for challenge... (${i + 1}/15)`);
      await page.waitForTimeout(2000);
    }

    // Wait for job cards to render
    const selectors = ['[data-testid="job-card"]', '[class*="job-card"]', '[class*="JobCard"]', 'a[href*="/jobs/"]'];
    for (const sel of selectors) {
      try { await page.waitForSelector(sel, { timeout: 8000 }); break; } catch { /* try next */ }
    }
    await page.waitForTimeout(2000);

    if (capturedItems.length > 0) {
      console.log(`  API capture: ${capturedItems.length} items`);
      for (const item of capturedItems) {
        const title   = (item.title ?? item.name ?? '').trim();
        const company = (item.company?.name ?? item.company ?? '').trim();
        const url     = item.url ?? item.href ?? item.apply_url ?? '';
        if (title && url) jobs.push({ title, company, location: 'Unknown', url: normalizeUrl(url) });
      }
    }

    if (jobs.length === 0) {
      // DOM extraction fallback — scroll to load all jobs (Getro uses infinite scroll)
      console.log('  API not captured — using DOM extraction with infinite scroll');

      let prevCount = 0;
      for (let scroll = 0; scroll < 20; scroll++) {
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForTimeout(1500);
        const count = await page.evaluate(() =>
          document.querySelectorAll('a[href*="/companies/"][href*="/jobs/"]').length
        );
        if (count === prevCount) break;
        prevCount = count;
        process.stdout.write(`\r  Scrolling... ${count} job links found`);
      }
      console.log('');

      const extracted = await page.evaluate((baseUrl) => {
        const results = [];
        const links = document.querySelectorAll('a[href*="/companies/"][href*="/jobs/"]');
        for (const a of links) {
          const href = a.getAttribute('href') ?? '';
          if (!href.match(/\/companies\/[^/]+\/jobs\/[^/]+/)) continue;
          const url = href.startsWith('http') ? href : `${baseUrl}${href}`;

          const titleEl = a.querySelector('h1,h2,h3,h4,[class*="title"],[class*="heading"]')
                       ?? a.closest('[class*="card"]')?.querySelector('h1,h2,h3,h4,[class*="title"]');
          const title = (titleEl?.textContent ?? a.textContent ?? '').trim().replace(/\s+/g, ' ');
          if (!title || title.length < 4) continue;

          const companyEl = a.closest('[class*="card"]')?.querySelector('[class*="company"],[class*="employer"],[class*="org"]');
          const company   = (companyEl?.textContent ?? '').trim();

          results.push({ title, company, location: 'Unknown', url: url.split('#')[0] });
        }
        return results;
      }, BASE_URL);

      console.log(`  DOM extraction: ${extracted.length} entries`);
      jobs.push(...extracted);
    }

  } finally {
    await browser.close().catch(() => {});
  }

  return jobs;
}

function writeOutputs(jobs) {
  const today = new Date().toISOString().split('T')[0];
  const header  = `\n\n# Pipeline — AllegisCyber Portfolio Scan ${today}\n\n`;
  const entries = jobs.map(j =>
    `- [ ] ${j.url}  <!-- ${j.company || 'Unknown'} — ${j.title} | ${j.location} | ${SOURCE} -->`
  ).join('\n');

  const existing = fs.existsSync(PIPELINE_PATH) ? fs.readFileSync(PIPELINE_PATH, 'utf8') : '';
  fs.writeFileSync(PIPELINE_PATH, existing.trimEnd() + header + entries + '\n');

  const histHeader = !fs.existsSync(HISTORY_PATH) ? 'url\ttitle\tcompany\tlocation\tpostedDate\tsource\tscannedAt\n' : '';
  const histRows   = jobs.map(j =>
    `${j.url}\t${j.title}\t${j.company || ''}\t${j.location || ''}\t\t${SOURCE}\t${new Date().toISOString()}`
  ).join('\n');
  appendScanHistory(HISTORY_PATH, histHeader + histRows + '\n');
}

async function main() {
  console.log('\nAllegisCyber Portfolio Scanner');
  console.log('─'.repeat(60));
  if (DRY_RUN) console.log('Mode: dry-run');

  const rawJobs = await scrapeWithPlaywright();
  if (!rawJobs || rawJobs.length === 0) {
    console.log('✗ No jobs retrieved.');
    process.exit(1);
  }

  const seen = loadSeen();
  const newJobs = [];
  const deduped = new Set();

  for (const job of rawJobs) {
    if (!job.title || !job.url) continue;
    if (deduped.has(job.url)) continue;
    deduped.add(job.url);
    if (!passesFilter(job.title, job.company)) continue;
    if (seen.has(job.url)) continue;
    newJobs.push(job);
  }

  console.log(`\n  Raw: ${rawJobs.length} | After filter+dedup: ${newJobs.length} new roles`);
  console.log('─'.repeat(60));

  if (newJobs.length === 0) { console.log('No new roles found.'); return; }

  console.log('\n' + 'Company'.padEnd(28) + 'Title'.padEnd(50) + 'Location');
  console.log('─'.repeat(95));
  for (const j of newJobs) {
    console.log((j.company || 'Unknown').slice(0, 27).padEnd(28) + j.title.slice(0, 49).padEnd(50) + j.location);
  }

  if (!DRY_RUN) {
    writeOutputs(newJobs);
    console.log(`\n✓ ${newJobs.length} roles written to data/pipeline.md`);
  } else {
    console.log('\n[dry-run] pipeline.md not modified.');
  }
}

main().catch(error => {recordSourceFailure(RUNTIME,'scanner',error);throw error;}).catch(console.error);
