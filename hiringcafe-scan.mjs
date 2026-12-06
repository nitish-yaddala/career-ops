import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment, windowsChildEnvironment } from './lib/runtime-context.mjs';
/**
 * HiringCafe Scanner — uses Windows Chrome via Playwright to bypass Cloudflare.
 * The real API is GET /api/search-jobs?sv=control (discovered by intercepting the live site).
 *
 * Usage: node hiringcafe-scan.mjs [--canada] [--usa] [--all]
 *
 * WSL note: Playwright's pipe-based CDP doesn't cross the WSL↔Windows boundary.
 * Fix: when running under WSL Linux node, this script re-launches itself via
 * Windows node.exe so that Chrome's pipe transport stays entirely within the
 * Windows process space. Both Linux node and Windows node must be on PATH.
 */

import { chromium } from 'playwright';
import { spawnSync } from 'child_process';
import fs from 'fs';
import { appendScanHistory } from './lib/scan-history.mjs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  JOB_SCAN_ENVIRONMENT_KEYS,
  safeChildEnvironment,
} from './lib/safe-child-environment.mjs';

// ── WSL self-relaunch guard ───────────────────────────────────────────────────
// Must come after static imports (ES module constraint) but before main() runs.
const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

if (process.platform === 'linux' && !process.env.HC_WINDOWS_NODE) {
  windowsChildEnvironment(RUNTIME);
  const test = spawnSync('node.exe', ['--version'], {
    encoding: 'utf8',
    env: childEnvironment(RUNTIME),
  });
  if (test.status === 0) {
    console.log(`Re-launching via Windows node (${test.stdout.trim()}) — fixes WSL/Chrome CDP pipe...`);
    const scriptWin = process.argv[1].replace(/^\/mnt\/([a-z])\//, (_, d) => `${d.toUpperCase()}:\\`).replace(/\//g, '\\');
    const cwdWin    = RUNTIME.workspaceRoot.replace(/^\/mnt\/([a-z])\//, (_, d) => `${d.toUpperCase()}:\\`).replace(/\//g, '\\');
    const result = spawnSync('node.exe', [scriptWin, ...RUNTIME.args], {
      stdio: 'inherit',
      env: windowsChildEnvironment(RUNTIME, 
        { HC_WINDOWS_NODE: '1' },
        JOB_SCAN_ENVIRONMENT_KEYS,
      ),
      cwd: cwdWin,
    });
    if(result.error)recordSourceFailure(RUNTIME,'Windows browser relaunch',result.error);
    else if(RUNTIME.outcomes)RUNTIME.outcomes.state.emitted=true;
    process.exit(result.status ?? 1);
  }
  console.warn('node.exe not on PATH — trying Linux node (Chrome CDP may fail).');
  // Log degraded-mode to scan-history so pipeline manifest shows the gap
  try {
    const histPath = path.join(RUNTIME.workspaceRoot, 'data/scan-history.tsv');
    const entry = `${new Date().toISOString().split('T')[0]}\thiringcafe\tdegraded\tnode.exe not on PATH — Chrome CDP may fail\n`;
    appendScanHistory(histPath, entry);
  } catch { /* non-fatal */ }
}

// Chrome executable: Windows path when running under Windows node, Linux path otherwise
const CHROME_EXE = process.platform === 'win32'
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe';

const __dirname = RUNTIME.workspaceRoot;

// ── Config ────────────────────────────────────────────────────────────────────

function readJsonEnvironment(name, fallback) {
  if (!process.env[name]) return fallback;
  try {
    return JSON.parse(process.env[name]);
  } catch (error) {
    throw new Error(`${name} contains invalid JSON: ${error.message}`);
  }
}

const DEFAULT_TITLE_FILTER = {
  positive: [
    'security engineer', 'application security', 'appsec', 'product security',
    'penetration tester', 'pentester', 'red team', 'offensive security',
    'security researcher', 'security consultant', 'cloud security',
    'security analyst', 'devsecops', 'detection engineer', 'incident response',
    'threat engineer', 'trust and safety',
  ],
  negative: [
    'junior', 'intern', 'embedded', 'firmware', 'fpga', 'asic',
    'physical security', 'security guard', 'loss prevention',
    'ts/sci', 'top secret', 'secret clearance', 'salesforce', 'cobol',
  ],
  negative_seniority: [
    'staff ', 'principal ', 'director', 'head of', ' vp ', 'vp ',
  ],
};
const TITLE_FILTER = sourceTitleFilter(RUNTIME, readJsonEnvironment('JOB_SCAN_TITLE_FILTER_JSON', DEFAULT_TITLE_FILTER));

// Search configurations — each triggers a UI search + API intercept
const DEFAULT_SEARCHES = [
  { label: 'Canada — Security Engineer',       query: 'security engineer',        location: 'Canada',         country: 'Canada' },
  { label: 'Canada — Application Security',    query: 'application security',      location: 'Canada',         country: 'Canada' },
  { label: 'Canada — Penetration Tester',      query: 'penetration tester',        location: 'Canada',         country: 'Canada' },
  { label: 'Canada — Cloud Security',          query: 'cloud security engineer',   location: 'Canada',         country: 'Canada' },
  { label: 'Canada — Product Security',        query: 'product security engineer', location: 'Canada',         country: 'Canada' },
  { label: 'Canada — Red Team',                query: 'red team engineer',          location: 'Canada',         country: 'Canada' },
  { label: 'USA — Security Engineer',          query: 'security engineer',         location: 'United States',  country: 'USA' },
  { label: 'USA — Application Security',       query: 'application security',      location: 'United States',  country: 'USA' },
  { label: 'USA — Penetration Tester',         query: 'penetration tester',        location: 'United States',  country: 'USA' },
  { label: 'USA — Cloud Security',             query: 'cloud security engineer',   location: 'United States',  country: 'USA' },
  { label: 'USA — Product Security',           query: 'product security engineer', location: 'United States',  country: 'USA' },
  { label: 'USA — AI Security',                query: 'ai security engineer',       location: 'United States',  country: 'USA' },
  { label: 'USA — Red Team / Offensive',       query: 'offensive security engineer', location: 'United States', country: 'USA' },
];
const SEARCHES = sourceSearches(RUNTIME, readJsonEnvironment('JOB_SCAN_SEARCHES_JSON', DEFAULT_SEARCHES));

const args = RUNTIME.args;
const wantUSA    = args.includes('--usa')    || args.includes('--all') || args.length === 0;
const wantCanada = args.includes('--canada') || args.includes('--all') || args.length === 0;

const activeSearches = RUNTIME.source || process.env.JOB_SCAN_ACTIVE === '1'
  ? SEARCHES
  : SEARCHES.filter(s =>
      (wantUSA && s.country === 'USA') || (wantCanada && s.country === 'Canada')
    );

// ── Dedup ─────────────────────────────────────────────────────────────────────

function loadSeen() {
  const seen = new Set();
  const historyPath = path.join(__dirname, 'data/scan-history.tsv');
  const pipelinePath = path.join(__dirname, 'data/pipeline.md');

  if (fs.existsSync(historyPath)) {
    for (const line of fs.readFileSync(historyPath, 'utf8').split('\n').slice(1)) {
      const url = line.split('\t')[0]?.trim();
      if (url) seen.add(url);
    }
  }
  if (fs.existsSync(pipelinePath)) {
    for (const line of fs.readFileSync(pipelinePath, 'utf8').split('\n')) {
      const m = line.match(/https?:\/\/[^\s|]+/);
      if (m) seen.add(m[0].trim());
    }
  }
  return seen;
}

function passesFilter(title, company = "") {
  if (RUNTIME.source) return sourceMatches(RUNTIME, title, company);
  const t = title.toLowerCase();
  const hasPositive = TITLE_FILTER.positive.some(k => t.includes(k));
  const hasNegative = TITLE_FILTER.negative.some(k => t.includes(k));
  const hasSeniorityBlock = TITLE_FILTER.negative_seniority.some(k => t.includes(k));
  return hasPositive && !hasNegative && !hasSeniorityBlock;
}

// ── Extract job fields ────────────────────────────────────────────────────────

function extractJob(raw) {
  const info = raw.job_information || raw;
  const title = info.ti || info.title || info.jobTitle || raw.title || '';
  const company = info.cn || info.company || raw.company_name || raw.company || '';
  const url = raw.apply_url || info.url || info.apply_url || raw.url || '';
  const location = info.lo || info.location || raw.location || '';
  const salary = info.sa || info.salary || '';
  const remote = info.wt || info.remote || info.workplaceType || '';

  return { title, company, url, location, salary, remote };
}

// ── Intercept real API call by triggering a UI search ─────────────────────────

// Build the searchState object that HiringCafe uses for filtering
function buildSearchState(query, location, workplaceType = "any") {
  const base = {
    searchQuery: query,
    workplaceTypes: workplaceType === 'any' ? ['remote', 'hybrid', 'onsite'] : [workplaceType],
  };

  if (location === 'Canada') {
    base.locations = [{
      formatted_address: 'Canada',
      types: ['country'],
      address_components: [{ long_name: 'Canada', short_name: 'CA', types: ['country'] }],
      options: { flexible_regions: ['anywhere_in_continent', 'anywhere_in_world'] },
    }];
  } else if (location === 'United States') {
    base.locations = [{
      formatted_address: 'United States',
      types: ['country'],
      address_components: [{ long_name: 'United States', short_name: 'US', types: ['country'] }],
      options: { flexible_regions: ['anywhere_in_continent', 'anywhere_in_world'] },
    }];
  } else if (location) {
    base.locations = [{
      formatted_address: location,
      types: ['locality'],
      address_components: [],
      options: { flexible_regions: ['anywhere_in_continent', 'anywhere_in_world'] },
    }];
  }

  return base;
}

async function performSearch(page, { query, location, label, workplace_type }) {
  console.log(`\n  🔍 ${label}`);

  const searchState = buildSearchState(query, location, workplace_type);

  // We'll intercept the next search API response
  let apiData = null;
  const capturePromise = new Promise(resolve => {
    const handler = async (response) => {
      const url = response.url();
      if (url.includes('/api/search-jobs') && !url.includes('get-total-count')) {
        try {
          const body = await response.json();
          page.off('response', handler);
          resolve(body);
        } catch {
          resolve(null);
        }
      }
    };
    page.on('response', handler);
    setTimeout(() => {
      page.off('response', handler);
      resolve(null);
    }, 25000);
  });

  try {
    // Use the searchState URL format — this triggers the filtered API call
    const searchUrl = `https://hiring.cafe/?searchState=${encodeURIComponent(JSON.stringify(searchState))}`;
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(3000);

    // Wait for CF challenge if needed
    const title = await page.title();
    if (title.includes('moment') || title.includes('Attention')) {
      for (let i = 0; i < 10; i++) {
        await page.waitForTimeout(2000);
        const t2 = await page.title();
        if (!t2.includes('moment') && !t2.includes('Attention')) break;
      }
    }

    apiData = await capturePromise;
  } catch (err) {
    console.log(`    ✗ Navigation error: ${err.message}`);
  }

  if (!apiData) {
    // Fallback: direct API call using the proper s parameter, with pagination
    console.log(`    → Navigation didn't trigger API, trying direct fetch...`);
    try {
      apiData = await page.evaluate(async ({ searchState }) => {
        const s = btoa(encodeURIComponent(JSON.stringify(searchState)));
        const allResults = [];
        let pageNum = 0;
        const pageSize = 100;

        while (true) {
          const params = new URLSearchParams({ s, sv: 'control', size: String(pageSize), page: String(pageNum) });
          const r = await fetch(`/api/search-jobs?${params}`, {
            credentials: 'include',
            headers: { 'Accept': 'application/json' },
          });
          if (!r.ok) return { error: r.status };
          const data = await r.json();
          const batch = data?.results ?? data?.jobs ?? data?.hits;
          if (!Array.isArray(batch)) return { error: 'unrecognized search payload' };
          if (batch.length === 0) break;
          allResults.push(...batch);
          if (batch.length < pageSize) break;
          if (allResults.length >= 500) break; // safety cap per search
          pageNum++;
          await new Promise(res => setTimeout(res, 500));
        }

        return { results: allResults };
      }, { searchState });
    } catch (err) {
      console.log(`    ✗ Direct fetch error: ${err.message}`);
    }
  }

  if (!apiData || apiData.error) {
    console.log(`    ⚠ No data (${apiData?.error || 'timeout'})`);
    recordSourceFailure(RUNTIME,'HiringCafe search acquisition',new Error(`No usable search data: ${apiData?.error || 'timeout'}`));
    return [];
  }

  // Extract jobs from response
  let jobs = apiData.results || apiData.jobs || apiData.hits;
  if (!Array.isArray(jobs)) {
    for (const val of Object.values(apiData)) {
      if (Array.isArray(val) && val.length > 0) { jobs = val; break; }
    }
  }
  if (!Array.isArray(jobs)) {
    recordSourceFailure(RUNTIME,'HiringCafe search acquisition',new Error('Search payload did not contain a recognized jobs array.'));
    console.log('    ⚠ No data (unrecognized search payload)');
    return [];
  }

  console.log(`    → ${jobs.length} raw results`);
  return jobs;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const seen = loadSeen();
  const today = new Date().toISOString().slice(0, 10);

  console.log(`HiringCafe Scanner — ${today}`);
  console.log('━'.repeat(50));
  console.log('Launching Windows Chrome (bypasses Cloudflare)...');

  const browser = await sourceBrowser(RUNTIME,chromium).launch({
    executablePath: CHROME_EXE,
    headless: false,
    args: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
  });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Land on hiring.cafe to solve the Cloudflare challenge once
  console.log('Solving Cloudflare challenge on main page...');
  await page.goto('https://hiring.cafe/', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});

  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(2000);
    const t = await page.title();
    if (!t.includes('moment') && !t.includes('Attention')) {
      console.log(`  ✓ Cloudflare solved after ${(i+1)*2}s — ${t}`);
      break;
    }
    if (i === 11) {
      console.log('  ✗ Could not bypass Cloudflare. Exiting.');
      recordSourceFailure(RUNTIME,'HiringCafe initial acquisition',new Error('Access challenge remained unresolved; job data was not acquired.'));
      await browser.close();
      return;
    }
  }

  const allNew = [];
  const skipped = [];
  const historyRows = [];

  for (const search of activeSearches) {
    const rawJobs = await performSearch(page, search);

    for (const raw of rawJobs) {
      const job = extractJob(raw);
      if (!job.title || !job.url) continue;

      const urlKey = job.url.split('?')[0]; // normalize URL for dedup

      if (seen.has(job.url) || seen.has(urlKey)) {
        skipped.push({ ...job, reason: 'dup' });
        historyRows.push(`${job.url}\t${today}\thiringcafe-${search.country.toLowerCase()}\t${job.title}\t${job.company}\tskipped_dup`);
        continue;
      }

      if (!passesFilter(job.title, job.company)) {
        skipped.push({ ...job, reason: 'title' });
        historyRows.push(`${job.url}\t${today}\thiringcafe-${search.country.toLowerCase()}\t${job.title}\t${job.company}\tskipped_title`);
        continue;
      }

      seen.add(job.url);
      seen.add(urlKey);
      allNew.push({ ...job, country: search.country, label: search.label });
      historyRows.push(`${job.url}\t${today}\thiringcafe-${search.country.toLowerCase()}\t${job.title}\t${job.company}\tadded`);
    }

    await page.waitForTimeout(1500);
  }

  await browser.close();

  // ── Print results ────────────────────────────────────────────────────────────

  console.log('\n' + '━'.repeat(50));
  console.log(`HiringCafe Scan Complete — ${today}`);
  console.log('━'.repeat(50));
  console.log(`Searches run:  ${activeSearches.length}`);
  console.log(`New roles:     ${allNew.length}`);
  console.log(`Duplicates:    ${skipped.filter(s => s.reason === 'dup').length}`);
  console.log(`Title-skipped: ${skipped.filter(s => s.reason === 'title').length}`);

  if (allNew.length === 0) {
    console.log('\nNo new roles found.');
    return;
  }

  const usaRoles    = allNew.filter(j => j.country === 'USA');
  const canadaRoles = allNew.filter(j => j.country === 'Canada');

  if (canadaRoles.length > 0) {
    console.log(`\n## NEW CANADA ROLES [CANADA] (${canadaRoles.length})`);
    for (const j of canadaRoles) {
      const meta = [j.location, j.salary, j.remote].filter(Boolean).join(' | ');
      console.log(`  - [ ] ${j.url} | ${j.company} | ${j.title}${meta ? ' | ' + meta : ''}`);
    }
  }

  if (usaRoles.length > 0) {
    console.log(`\n## NEW USA ROLES (${usaRoles.length})`);
    for (const j of usaRoles) {
      const meta = [j.location, j.salary, j.remote].filter(Boolean).join(' | ');
      console.log(`  - [ ] ${j.url} | ${j.company} | ${j.title}${meta ? ' | ' + meta : ''}`);
    }
  }

  // ── Write pipeline.md ────────────────────────────────────────────────────────

  const pipelinePath = path.join(__dirname, 'data/pipeline.md');
  let append = `\n\n# Pipeline — HiringCafe Scan ${today}\n`;

  if (canadaRoles.length > 0) {
    append += '\n## Canada Roles [CANADA]\n\n';
    for (const j of canadaRoles) {
      const meta = [j.location, j.salary, j.remote].filter(Boolean).join(' | ');
      append += `- [ ] ${j.url} | ${j.company} | ${j.title}${meta ? ' | ' + meta : ''}\n`;
    }
  }
  if (usaRoles.length > 0) {
    append += '\n## USA Roles\n\n';
    for (const j of usaRoles) {
      const meta = [j.location, j.salary, j.remote].filter(Boolean).join(' | ');
      append += `- [ ] ${j.url} | ${j.company} | ${j.title}${meta ? ' | ' + meta : ''}\n`;
    }
  }

  fs.appendFileSync(pipelinePath, append);
  console.log(`\n✓ Written to pipeline.md`);

  if (historyRows.length > 0) {
    const histPath = path.join(__dirname, 'data/scan-history.tsv');
    fs.appendFileSync(histPath, '\n' + historyRows.join('\n'));
    console.log(`✓ Written ${historyRows.length} rows to scan-history.tsv`);
  }
}

main().catch(error => {recordSourceFailure(RUNTIME,'scanner',error);throw error;}).catch(err => { console.error('Fatal:', err); process.exit(1); });
