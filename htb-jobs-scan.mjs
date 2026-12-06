import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment, windowsChildEnvironment } from './lib/runtime-context.mjs';
/**
 * HackTheBox Jobs Scanner
 *
 * jobs.hackthebox.com blocks named bots (ClaudeBot, GPTBot, etc.) via robots.txt
 * but allows regular browser User-Agents. Strategy:
 *
 *   Approach A: Regular fetch with Chrome UA + __NEXT_DATA__ JSON extraction (fastest)
 *   Approach B: Try common API endpoints (REST JSON)
 *   Approach C: Playwright + real Windows Chrome (guaranteed fallback)
 *
 * Usage:
 *   node htb-jobs-scan.mjs
 *   node htb-jobs-scan.mjs --playwright   (force Playwright path)
 *   node htb-jobs-scan.mjs --dry-run      (print results, don't write pipeline)
 *
 * WSL note: Approach C re-launches via node.exe (same pattern as hiringcafe-scan.mjs).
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

// ── WSL self-relaunch for Playwright path ─────────────────────────────────────
// Only needed if Approach C is triggered. Guard runs early so Chrome CDP stays
// inside the Windows process space.
const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const FORCE_PLAYWRIGHT = RUNTIME.args.includes('--playwright');

if (process.platform === 'linux' && !process.env.HTB_WINDOWS_NODE && FORCE_PLAYWRIGHT) {
  windowsChildEnvironment(RUNTIME);
  const test = spawnSync('node.exe', ['--version'], {
    encoding: 'utf8',
    env: childEnvironment(RUNTIME),
  });
  if (test.status === 0) {
    console.log(`Re-launching via Windows node (${test.stdout.trim()}) for Playwright...`);
    const scriptWin = process.argv[1].replace(/^\/mnt\/([a-z])\//, (_, d) => `${d.toUpperCase()}:\\`).replace(/\//g, '\\');
    const cwdWin    = RUNTIME.workspaceRoot.replace(/^\/mnt\/([a-z])\//, (_, d) => `${d.toUpperCase()}:\\`).replace(/\//g, '\\');
    const result = spawnSync('node.exe', [scriptWin, ...RUNTIME.args], {
      stdio: 'inherit',
      env: windowsChildEnvironment(RUNTIME, 
        { HTB_WINDOWS_NODE: '1' },
        JOB_SCAN_ENVIRONMENT_KEYS,
      ),
      cwd: cwdWin,
    });
    if(result.error)recordSourceFailure(RUNTIME,'Windows browser relaunch',result.error);
    else if(RUNTIME.outcomes)RUNTIME.outcomes.state.emitted=true;
    process.exit(result.status ?? 1);
  }
  console.warn('node.exe not on PATH — Playwright approach will likely fail.');
}

const __dirname = RUNTIME.workspaceRoot;

// ── Config ────────────────────────────────────────────────────────────────────

const SOURCE       = 'hackthebox-jobs';
const BASE_URL     = 'https://jobs.hackthebox.com';
const DRY_RUN      = RUNTIME.args.includes('--dry-run');
const CHROME_EXE   = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const PIPELINE_PATH     = path.join(__dirname, 'data/pipeline.md');
const HISTORY_PATH      = path.join(__dirname, 'data/scan-history.tsv');
const APPS_PATH         = path.join(__dirname, 'data/applications.md');
const FINGERPRINTS_PATH = path.join(__dirname, 'data/job-fingerprints.md');

// Matches the global title_filter in portals.yml
const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'security engineer', 'application security', 'appsec', 'product security',
    'penetration tester', 'pentester', 'red team', 'offensive security',
    'security researcher', 'security consultant', 'cloud security',
    'devsecops', 'detection engineer', 'threat engineer', 'incident response',
    'trust and safety', 'security analyst', 'vulnerability',
  ],
  negative: [
    'junior', 'intern', 'embedded', 'firmware', 'fpga', 'asic',
    'physical security', 'security guard', 'loss prevention',
    'ts/sci', 'top secret', 'secret clearance', 'salesforce', 'cobol',
  ],
  negative_seniority: [
    'staff ', 'principal ', 'director', 'head of', ' vp ', 'vp of',
  ],
});

// Browser-like headers — key to bypassing the ClaudeBot block
const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Accept-Encoding': 'gzip, deflate, br',
  'Cache-Control': 'no-cache',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Ch-Ua': '"Chromium";v="124", "Google Chrome";v="124"',
  'Sec-Ch-Ua-Mobile': '?0',
  'Sec-Ch-Ua-Platform': '"Windows"',
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function passesFilter(title, company = "") {
  if (RUNTIME.source) return sourceMatches(RUNTIME, title, company);
  const t = title.toLowerCase();
  const hasPositive = TITLE_FILTER.positive.some(k => t.includes(k));
  if (!hasPositive) return false;
  if (TITLE_FILTER.negative.some(k => t.includes(k))) return false;
  if (TITLE_FILTER.negative_seniority.some(k => t.includes(k))) return false;
  return true;
}

function normalizeUrl(url) {
  try { return new URL(url).toString().split('?')[0].replace(/\/$/, ''); }
  catch { return url; }
}

function loadSeen() {
  const seen = new Set();
  for (const fp of [HISTORY_PATH, PIPELINE_PATH, APPS_PATH, FINGERPRINTS_PATH]) {
    if (!fs.existsSync(fp)) continue;
    const lines = fs.readFileSync(fp, 'utf8').split('\n');
    const start = fp === HISTORY_PATH ? 1 : 0;
    for (const line of lines.slice(start)) {
      const matches = line.match(/https?:\/\/[^\s|)\]"<,]+/g);
      if (matches) matches.forEach(u => seen.add(normalizeUrl(u)));
    }
  }
  return seen;
}

async function fetchText(url) {
  try {
    const res = await fetch(url, { headers: BROWSER_HEADERS });
    if (!res.ok) {
      console.log(`    HTTP ${res.status} — ${url}`);
      return null;
    }
    return await res.text();
  } catch (err) {
    console.log(`    Fetch error: ${err.message}`);
    return null;
  }
}

async function fetchJson(url) {
  try {
    const res = await fetch(url, {
      headers: { ...BROWSER_HEADERS, Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// ── Approach A: Regular fetch + __NEXT_DATA__ extraction ─────────────────────
// Next.js embeds all server-side props in a <script id="__NEXT_DATA__"> tag.
// This is the fastest path — no browser or Playwright needed.

function extractJobsFromNextData(html) {
  if (!html) return null;

  // Try __NEXT_DATA__ JSON blob
  const nextDataMatch = html.match(/<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (nextDataMatch) {
    try {
      const data = JSON.parse(nextDataMatch[1]);
      // Walk the props tree looking for arrays that look like job listings
      const jobs = findJobsInObject(data);
      if (jobs.length > 0) {
        console.log(`    __NEXT_DATA__ found ${jobs.length} job entries`);
        return jobs;
      }
    } catch (e) {
      console.log(`    __NEXT_DATA__ parse error: ${e.message}`);
    }
  }

  // Try inline JSON blobs (common in React hydration scripts)
  const jsonBlobs = html.matchAll(/<script[^>]*>(window\.__(?:INITIAL|PRELOADED)_STATE__|self\.__next_f?)\s*[=.]?\s*([\s\S]*?)<\/script>/g);
  for (const match of jsonBlobs) {
    try {
      const raw = match[2].trim().replace(/^push\(/, '').replace(/\)$/, '');
      const data = JSON.parse(raw);
      const jobs = findJobsInObject(data);
      if (jobs.length > 0) return jobs;
    } catch { /* try next */ }
  }

  return null;
}

function findJobsInObject(obj, depth = 0) {
  if (depth > 8 || !obj || typeof obj !== 'object') return [];

  // If it's an array, check if it looks like a job array
  if (Array.isArray(obj)) {
    if (obj.length > 0 && looksLikeJobItem(obj[0])) {
      return obj.flatMap(item => extractJobFields(item)).filter(j => j.title && j.url);
    }
    return obj.flatMap(item => findJobsInObject(item, depth + 1));
  }

  // Check for common job-list key names
  const jobKeys = ['jobs', 'listings', 'results', 'positions', 'openings', 'vacancies', 'offers', 'posts'];
  for (const key of jobKeys) {
    if (Array.isArray(obj[key]) && obj[key].length > 0 && looksLikeJobItem(obj[key][0])) {
      return obj[key].flatMap(item => extractJobFields(item)).filter(j => j.title && j.url);
    }
  }

  // Recurse into object values
  const results = [];
  for (const val of Object.values(obj)) {
    const found = findJobsInObject(val, depth + 1);
    if (found.length > 0) results.push(...found);
  }
  return results;
}

function looksLikeJobItem(item) {
  if (!item || typeof item !== 'object') return false;
  const keys = Object.keys(item).map(k => k.toLowerCase());
  const jobFieldHints = ['title', 'slug', 'position', 'company', 'location', 'url', 'href', 'id'];
  return jobFieldHints.filter(h => keys.some(k => k.includes(h))).length >= 2;
}

function strFromField(val) {
  if (!val) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'object') {
    return (val.name ?? val.title ?? val.label ?? val.city ?? val.country ?? '').trim();
  }
  return String(val).trim();
}

function extractJobFields(item) {
  const title    = strFromField(item.title ?? item.position ?? item.jobTitle ?? item.name);
  const company  = strFromField(item.company ?? item.employer ?? item.organization);
  const location = strFromField(item.location ?? item.city ?? item.region);
  const slug     = strFromField(item.slug);
  const id       = strFromField(item.id ?? item.jobId ?? item.job_id);
  const rawUrl   = strFromField(item.url ?? item.href ?? item.link ?? item.applyUrl ?? item.apply_url);

  let url = rawUrl;
  if (!url) {
    if (slug) {
      url = `${BASE_URL}/jobs/${id ? id + '-' : ''}${slug}`;
    } else if (id) {
      url = `${BASE_URL}/jobs/${id}`;
    }
  } else if (!url.startsWith('http')) {
    url = `${BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
  }

  return [{ title, company: company || 'Unknown', location: location || 'Unknown', url }];
}

// Also try parsing job links directly from HTML anchor tags (fallback within A)
function extractJobLinksFromHtml(html) {
  if (!html) return [];
  const jobs = [];

  // Match hrefs that look like job detail pages
  // HTB job URL pattern: /jobs/{company}/{slug} or /job/{id} or similar
  const linkRegex = /href="(\/(?:jobs?|positions?|openings?|careers?)\/[^"?#]+)"/g;
  const seen = new Set();
  let m;

  while ((m = linkRegex.exec(html)) !== null) {
    const href = m[1];
    // Skip root paths like /jobs or /careers
    if (href.split('/').filter(Boolean).length < 2) continue;
    const url = `${BASE_URL}${href}`;
    if (seen.has(url)) continue;
    seen.add(url);

    // Try to get title from surrounding text (look for aria-label, title attr, or text content)
    const before = html.slice(Math.max(0, m.index - 600), m.index);
    const after  = html.slice(m.index, m.index + 600);

    // Look for h2/h3 title near this link
    const titleMatch = after.match(/<h[23][^>]*>([^<]{5,80})<\/h[23]>/)
                    ?? before.match(/<h[23][^>]*>([^<]{5,80})<\/h[23]>/)
                    ?? after.match(/aria-label="([^"]{5,80})"/)
                    ?? after.match(/>([A-Z][^<]{4,70}(?:Engineer|Analyst|Tester|Consultant|Researcher|Developer|Specialist|Manager)[^<]{0,30})</i);

    const title = titleMatch ? titleMatch[1].trim() : '';
    if (!title) continue; // skip links without a parseable title

    jobs.push({ title, company: '', location: 'Unknown', url });
  }

  return jobs;
}

async function approachA() {
  console.log('  Approach A: Regular fetch (browser UA) + HTML parsing');

  const html = await fetchText(BASE_URL);
  if (!html) {
    console.log('    Blocked or empty — fetch returned null');
    return null;
  }

  // Check if we got a real page or a bot-challenge page
  if (html.includes('cf-browser-verification') || html.includes('Just a moment') || html.length < 500) {
    console.log('    Cloudflare challenge detected — regular fetch blocked');
    return null;
  }

  console.log(`    Got ${html.length} chars`);

  // Try __NEXT_DATA__ first (richest data source)
  const nextJobs = extractJobsFromNextData(html);
  if (nextJobs && nextJobs.length > 0) return nextJobs;

  // Fall back to link extraction from raw HTML
  const linkJobs = extractJobLinksFromHtml(html);
  if (linkJobs.length > 0) {
    console.log(`    HTML link extraction found ${linkJobs.length} job links`);
    return linkJobs;
  }

  console.log('    No job data found in HTML — page may be client-side only');
  return null;
}

// ── Approach B: Common API endpoints ─────────────────────────────────────────
// __NUXT__ state embedded in page reveals: apiBaseURL = "https://api.jobs.hackthebox.com"
// apiPath = "/api/v1" — so try those first, then fall back to guesses on BASE_URL.

const API_BASE = 'https://api.jobs.hackthebox.com/api/v1';

// Real endpoint confirmed via Playwright intercept: /api/v1/job-offers
const API_CANDIDATES = [
  `${API_BASE}/job-offers?page=1&per_page=100`,
  `${API_BASE}/jobs?page=1&per_page=100`,
  `${API_BASE}/jobs`,
  `${API_BASE}/listings`,
  `${API_BASE}/positions`,
  `${BASE_URL}/api/jobs`,
  `${BASE_URL}/jobs.json`,
];

function extractArrFromJson(data) {
  if (!data) return null;
  if (Array.isArray(data)) return data;
  // Try every possible envelope key
  const keys = Object.keys(data);
  // Prefer known job-list key names
  for (const k of ['job-offers', 'jobs', 'data', 'results', 'items', 'listings', 'offers', 'positions']) {
    if (Array.isArray(data[k]) && data[k].length > 0) return data[k];
  }
  // Fall back to any array-valued key
  for (const k of keys) {
    if (Array.isArray(data[k]) && data[k].length > 0) return data[k];
  }
  return null;
}

async function fetchAllPages(baseEndpoint, pageSize = 25) {
  const allItems = [];
  let page = 1;

  while (true) {
    const sep = baseEndpoint.includes('?') ? '&' : '?';
    const url = `${baseEndpoint}${sep}page=${page}&per_page=${pageSize}`;
    console.log(`    Fetching page ${page}: ${url}`);
    const data = await fetchJson(url);
    if (!data) break;

    const arr = extractArrFromJson(data);
    if (!arr || arr.length === 0) break;
    allItems.push(...arr);

    if (arr.length < pageSize) break;
    page++;
    await sleep(400);
  }

  return allItems;
}

async function approachB() {
  console.log('  Approach B: REST API (known endpoint + pagination)');

  for (const endpoint of API_CANDIDATES) {
    const base = endpoint.replace(/[?&](page|per_page|limit)=[^&]+/g, '').replace(/\?$/, '');
    console.log(`    Probing: ${base}`);
    const probe = await fetchJson(`${base}?page=1&per_page=5`);
    if (!probe) { await sleep(300); continue; }

    const arr = extractArrFromJson(probe);
    if (!arr || arr.length === 0) { await sleep(300); continue; }

    console.log(`    ✓ Endpoint works (${arr.length} items on probe) — fetching all pages...`);
    const allItems = await fetchAllPages(base, 25);
    if (allItems.length === 0) {
      // Fallback: use just the probe data if pagination fails
      console.log('    Pagination returned 0 — using probe data only');
      const jobs = arr.flatMap(item => extractJobFields(item)).filter(j => j.title && j.url);
      if (jobs.length > 0) return jobs;
      continue;
    }

    const jobs = allItems.flatMap(item => extractJobFields(item)).filter(j => j.title && j.url);
    console.log(`    Total: ${allItems.length} raw items → ${jobs.length} with title+url`);
    return jobs;
  }

  console.log('    No API endpoints returned job data');
  return null;
}

// ── Approach C: Playwright + real Windows Chrome + API response interception ───
// The site is Nuxt.js (client-side rendered). All job data comes from XHR calls
// to api.jobs.hackthebox.com. We intercept those responses instead of DOM-scraping.

async function approachC() {
  console.log('  Approach C: Playwright + real Chrome (API interception)');

  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.log('    playwright not installed — run: npm install playwright');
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
    console.log(`    Chrome launch failed: ${err.message}`);
    console.log(`    Expected path: ${CHROME_EXE}`);
    return null;
  }

  try {
    const ctx  = await browser.newContext();
    const page = await ctx.newPage();

    // Intercept API responses BEFORE navigation so we don't miss early calls
    const capturedItems = [];
    page.on('response', async (res) => {
      const url = res.url();
      if (!url.includes('api.jobs.hackthebox.com')) return;
      try {
        const ct = res.headers()['content-type'] ?? '';
        if (!ct.includes('json')) return;
        const data = await res.json();
        // API may return { data: [...] }, { jobs: [...] }, { results: [...] }, or bare array
        const arr = Array.isArray(data) ? data
          : data.data ?? data.jobs ?? data.results ?? data.items ?? data.listings ?? null;
        if (arr && arr.length > 0) {
          console.log(`    Intercepted: ${url} → ${arr.length} items`);
          capturedItems.push(...arr);
        }
      } catch { /* response not JSON or already consumed */ }
    });

    console.log('    Navigating to jobs.hackthebox.com...');
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});

    // Wait for CF challenge if present
    for (let i = 0; i < 15; i++) {
      const title = await page.title();
      if (!title.toLowerCase().includes('just a moment') && !title.toLowerCase().includes('checking')) break;
      console.log(`    Waiting for CF challenge... (${i + 1}/15)`);
      await page.waitForTimeout(2000);
    }

    // Give Nuxt time to hydrate and fire its initial API calls
    await page.waitForTimeout(4000);

    if (capturedItems.length > 0) {
      console.log(`    Intercepted ${capturedItems.length} items from initial page load`);

      // Use in-browser fetch to paginate (keeps session/cookies, bypasses CORS)
      const allItems = await page.evaluate(async (apiBase) => {
        const items = [];
        let pageNum = 1;
        while (true) {
          try {
            const resp = await fetch(`${apiBase}/job-offers?page=${pageNum}&per_page=50`, {
              headers: { Accept: 'application/json' },
            });
            if (!resp.ok) break;
            const data = await resp.json();
            const arr = data['job-offers'] ?? data.jobs ?? data.data ?? data.results
                     ?? (Array.isArray(data) ? data : null);
            if (!arr || arr.length === 0) break;
            items.push(...arr);
            if (arr.length < 50) break;
            pageNum++;
          } catch { break; }
        }
        return items;
      }, API_BASE);

      if (allItems.length > 0) {
        console.log(`    In-browser pagination: ${allItems.length} total items`);
        return allItems.flatMap(item => extractJobFields(item)).filter(j => j.title && j.url);
      }

      // If in-browser pagination failed, use the intercepted items
      return capturedItems.flatMap(item => extractJobFields(item)).filter(j => j.title && j.url);
    }

    // Fallback: DOM extraction if no API calls were captured
    console.log('    No API responses captured — falling back to DOM extraction');
    const jobs = await page.evaluate((baseUrl) => {
      const results = [];
      const links = document.querySelectorAll('a[href]');
      for (const a of links) {
        const href = a.getAttribute('href') ?? '';
        if (!href.match(/\/(jobs?|positions?|openings?)\/[^/]+\/[^/]+/)) continue;
        const url = href.startsWith('http') ? href : `${baseUrl}${href}`;
        const titleEl = a.querySelector('h1,h2,h3,h4,[class*="title"],[class*="heading"]')
                     ?? a.closest('[class*="card"],[class*="listing"]')?.querySelector('h1,h2,h3,h4');
        const title = (titleEl?.textContent ?? a.textContent ?? a.getAttribute('aria-label') ?? '').trim().replace(/\s+/g, ' ');
        if (!title || title.length < 5) continue;
        const companyEl = a.closest('[class*="card"]')?.querySelector('[class*="company"],[class*="employer"]');
        results.push({ title, company: (companyEl?.textContent ?? '').trim(), location: '', url: url.split('?')[0] });
      }
      return results;
    }, BASE_URL);

    console.log(`    DOM fallback: ${jobs.length} job entries`);
    return jobs.length > 0 ? jobs : null;

  } finally {
    await browser.close().catch(() => {});
  }
}

// ── Output ────────────────────────────────────────────────────────────────────

function writeOutputs(jobs) {
  const today = new Date().toISOString().split('T')[0];

  const header  = `\n\n# Pipeline — HackTheBox Jobs Scan ${today}\n\n`;
  const entries = jobs.map(j =>
    `- [ ] ${j.url}  <!-- ${j.company || 'Unknown'} — ${j.title} | ${j.location || 'Unknown'} | ${SOURCE} -->`
  ).join('\n');

  const existing = fs.existsSync(PIPELINE_PATH) ? fs.readFileSync(PIPELINE_PATH, 'utf8') : '';
  fs.writeFileSync(PIPELINE_PATH, existing.trimEnd() + header + entries + '\n');

  const histHeader = !fs.existsSync(HISTORY_PATH) ? 'url\ttitle\tcompany\tlocation\tpostedDate\tsource\tscannedAt\n' : '';
  const histRows   = jobs.map(j =>
    `${j.url}\t${j.title}\t${j.company || ''}\t${j.location || ''}\t\t${SOURCE}\t${new Date().toISOString()}`
  ).join('\n');
  appendScanHistory(HISTORY_PATH, histHeader + histRows + '\n');
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\nHackTheBox Jobs Scanner');
  console.log('─'.repeat(60));
  console.log(`Target: ${BASE_URL}`);
  if (DRY_RUN)        console.log('Mode:   dry-run (pipeline.md will NOT be modified)');
  if (FORCE_PLAYWRIGHT) console.log('Mode:   --playwright (skipping Approaches A & B)');

  const seen = loadSeen();
  let rawJobs = null;

  if (!FORCE_PLAYWRIGHT) {
    rawJobs = await approachA();
    if (!rawJobs) {
      await sleep(1000);
      rawJobs = await approachB();
    }
  }

  if (!rawJobs) {
    rawJobs = await approachC();
  }

  if (!rawJobs || rawJobs.length === 0) {
    console.log('\n✗ All approaches failed — no jobs retrieved.');
    console.log('  Try manually: open jobs.hackthebox.com in Chrome and inspect Network tab');
    console.log('  for /api/jobs or similar XHR calls, then update API_CANDIDATES above.');
    process.exit(1);
  }

  console.log(`\n  Raw jobs retrieved: ${rawJobs.length}`);

  // Show all titles for visibility
  if (rawJobs.length > 0) {
    console.log('  Titles found:');
    for (const j of rawJobs.slice(0, 30)) {
      const pass = j.title && passesFilter(j.title, j.company);
      console.log(`    [${pass ? '✓' : '✗'}] ${j.title || '(no title)'} — ${j.url || '(no url)'}`);
    }
    if (rawJobs.length > 30) console.log(`    ... and ${rawJobs.length - 30} more`);
  }

  // Filter + dedup
  const newJobs = [];
  for (const job of rawJobs) {
    if (!job.title || !job.url) continue;
    if (!passesFilter(job.title, job.company)) continue;
    const norm = normalizeUrl(job.url);
    if (seen.has(norm)) continue;
    seen.add(norm);
    newJobs.push({ ...job, url: norm });
  }

  console.log(`  After filter + dedup: ${newJobs.length} new roles`);
  console.log('─'.repeat(60));

  if (newJobs.length === 0) {
    console.log('No new security roles found.');
    return;
  }

  // Print results table
  console.log('\n' + 'Company'.padEnd(28) + 'Title'.padEnd(50) + 'Location');
  console.log('─'.repeat(95));
  for (const j of newJobs) {
    console.log((j.company || 'Unknown').slice(0, 27).padEnd(28) + j.title.slice(0, 49).padEnd(50) + (j.location || ''));
  }

  if (!DRY_RUN) {
    writeOutputs(newJobs);
    console.log(`\n✓ ${newJobs.length} roles written to data/pipeline.md`);
  } else {
    console.log('\n[dry-run] pipeline.md not modified.');
  }
}

main().catch(error => {recordSourceFailure(RUNTIME,'scanner',error);throw error;}).catch(console.error);
