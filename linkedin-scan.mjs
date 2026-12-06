import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * LinkedIn Job Scanner — uses the public jobs-guest API (no login required).
 * LinkedIn exposes paginated job card HTML at:
 *   /jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=...&location=...&start=N
 *
 * Falls back to Playwright (Windows Chrome) if the fetch is rate-limited.
 *
 * Usage:
 *   node linkedin-scan.mjs             # USA + Canada
 *   node linkedin-scan.mjs --usa       # USA only
 *   node linkedin-scan.mjs --canada    # Canada only
 *   node linkedin-scan.mjs --days 3    # posted in last N days (default: 7)
 */

import { chromium } from 'playwright';
import fs from 'fs';
import { appendScanHistory } from './lib/scan-history.mjs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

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
    'devsecops', 'detection engineer', 'threat engineer',
  ],
  negative: [
    'junior', 'intern', 'embedded', 'firmware', 'fpga', 'asic',
    'physical security', 'security guard', 'loss prevention',
    'ts/sci', 'top secret', 'secret clearance',
    'salesforce', 'cobol', 'sap', 'ai trainer', 'data annotator',
    'it auditor', 'ot security', 'operational technology', 'cmmc',
    'instructor', 'manager,', 'sr. manager', 'analyst', 'devops /',
  ],
  negative_seniority: [
    'staff ', 'principal ', 'director', 'head of', ' vp ', 'vp of',
    'distinguished', 'fellow',
  ],
};
const TITLE_FILTER = sourceTitleFilter(RUNTIME, readJsonEnvironment('JOB_SCAN_TITLE_FILTER_JSON', DEFAULT_TITLE_FILTER));

// Companies known to spam job boards with duplicate state-by-state postings
// or staffing agencies that don't represent real direct hires
const DEFAULT_COMPANY_BLOCKLIST = [
  'dataannotation', 'data annotation', 'alignerr',
  'jobgether', 'joveo', 'crossing hurdles', 'synergis',
  'interex group', 'net2source', 'neerinfo', 'silpa companies',
  'specialized recruiting', 'constellation search', 'maestro search',
  'equiliem', 'blue star partners', 'jobs via dice', 'agilyti',
  'pyrrhonian', 'rex.zone',
];
const COMPANY_BLOCKLIST = new Set([
  ...DEFAULT_COMPANY_BLOCKLIST,
  ...readJsonEnvironment('JOB_SCAN_COMPANY_BLOCKLIST_JSON', []),
]);

// LinkedIn geoIds
const GEO = {
  'United States': '103644278',
  'Canada':        '101174742',
};

// Time filter: r86400=24h, r604800=7d, r2592000=30d
const TIME_FILTERS = {
  1: 'r86400',
  3: 'r259200',
  7: 'r604800',
  14: 'r1209600',
  30: 'r2592000',
};

// broad = stop at start=100 (4 pages); specific = stop at start=75 (3 pages)
// hybrid = f_WT=3 (hybrid/in-person); remote = f_WT=2; canada = no f_WT filter
const DEFAULT_SEARCHES = [
  { label: 'USA — Security Engineer (remote)',      keywords: 'security engineer',               location: 'United States', fWT: '2', cap: 'broad' },
  { label: 'USA — Security Engineer (hybrid)',      keywords: 'security engineer',               location: 'United States', fWT: '3', cap: 'broad' },
  { label: 'USA — Application Security (remote)',   keywords: 'application security engineer',   location: 'United States', fWT: '2', cap: 'specific' },
  { label: 'USA — Application Security (hybrid)',   keywords: 'application security',            location: 'United States', fWT: '3', cap: 'specific' },
  { label: 'USA — Product Security (remote)',       keywords: 'product security engineer',       location: 'United States', fWT: '2', cap: 'broad' },
  { label: 'USA — Offensive Security (remote)',     keywords: 'offensive security engineer',     location: 'United States', fWT: '2', cap: 'broad' },
  { label: 'USA — Penetration Tester (remote)',     keywords: 'penetration tester',              location: 'United States', fWT: '2', cap: 'broad' },
  { label: 'USA — Cloud Security (remote)',         keywords: 'cloud security engineer',         location: 'United States', fWT: '2', cap: 'broad' },
  { label: 'USA — AI Security (remote)',            keywords: 'AI security engineer',            location: 'United States', fWT: '2', cap: 'broad' },
  { label: 'USA — AppSec Consultant (remote)',      keywords: 'application security consultant', location: 'United States', fWT: '2', cap: 'specific' },
  { label: 'Canada — Security Engineer',            keywords: 'security engineer',               location: 'Canada',         fWT: null, cap: 'broad' },
  { label: 'Canada — Application Security',         keywords: 'application security',            location: 'Canada',         fWT: null, cap: 'specific' },
  { label: 'Canada — Product Security',         keywords: 'product security engineer',   location: 'Canada',         fWT: null, cap: 'broad' },
];
const SEARCHES = sourceSearches(RUNTIME, readJsonEnvironment('JOB_SCAN_SEARCHES_JSON', DEFAULT_SEARCHES));

// ── Args ──────────────────────────────────────────────────────────────────────

const args = RUNTIME.args;
const wantUSA    = args.includes('--usa')    || (!args.includes('--canada') && !args.includes('--usa'));
const wantCanada = args.includes('--canada') || (!args.includes('--canada') && !args.includes('--usa'));
const daysArg    = args.find(a => a.startsWith('--days'));
const configuredDays = Number(sourceValue(RUNTIME, 'JOB_SCAN_DAYS', process.env.JOB_SCAN_DAYS));
const days       = daysArg
  ? parseInt(daysArg.split('=')[1] ?? args[args.indexOf(daysArg) + 1])
  : Number.isInteger(configuredDays) ? configuredDays : 7;
const timeFilter = TIME_FILTERS[days] ?? 'r604800';

const activeSearches = RUNTIME.source || process.env.JOB_SCAN_ACTIVE === '1'
  ? SEARCHES
  : SEARCHES.filter(s =>
      (wantUSA    && s.location === 'United States') ||
      (wantCanada && s.location === 'Canada')
    );

// ── Dedup ─────────────────────────────────────────────────────────────────────

function loadSeen() {
  const seen = new Set();
  const historyPath = path.join(__dirname, 'data/scan-history.tsv');
  const pipelinePath = path.join(__dirname, 'data/pipeline.md');
  const applicationsPath = path.join(__dirname, 'data/applications.md');
  const fingerprintsPath = path.join(__dirname, 'data/job-fingerprints.md');

  // scan-history.tsv: col 0 = linkedin URL, col 1 = ATS URL (may be empty)
  if (fs.existsSync(historyPath)) {
    for (const line of fs.readFileSync(historyPath, 'utf8').split('\n').slice(1)) {
      const cols = line.split('\t');
      if (cols[0]) seen.add(cols[0].trim().split('?')[0]);
      if (cols[1]) seen.add(cols[1].trim().split('?')[0]); // ATS URL
    }
  }

  // All other files: extract any URL
  for (const filePath of [pipelinePath, applicationsPath, fingerprintsPath]) {
    if (!fs.existsSync(filePath)) continue;
    for (const line of fs.readFileSync(filePath, 'utf8').split('\n')) {
      const matches = line.match(/https?:\/\/[^\s|)\]"]+/g);
      if (matches) matches.forEach(u => seen.add(u.trim().split('?')[0]));
    }
  }
  return seen;
}

function passesFilter(title, company) {
  if (RUNTIME.source) return sourceMatches(RUNTIME, title, company);
  const t = title.toLowerCase();
  const c = (company || '').toLowerCase();
  if (COMPANY_BLOCKLIST.has(c) || [...COMPANY_BLOCKLIST].some(b => c.includes(b))) return false;
  const hasPositive = TITLE_FILTER.positive.some(k => t.includes(k));
  const hasNegative = TITLE_FILTER.negative.some(k => t.includes(k));
  const hasSeniorityBlock = TITLE_FILTER.negative_seniority.some(k => t.includes(k));
  return hasPositive && !hasNegative && !hasSeniorityBlock;
}

// Dedup by company+title (same role posted across multiple states = one entry)
function dedupeByCompanyTitle(jobs) {
  const seen = new Map();
  const result = [];
  for (const job of jobs) {
    const key = `${job.company.toLowerCase().trim()}|||${job.title.toLowerCase().trim()}`;
    if (!seen.has(key)) {
      seen.set(key, true);
      result.push(job);
    }
  }
  return result;
}

// ── LinkedIn jobs-guest API fetch ─────────────────────────────────────────────

function buildSearchUrl(keywords, location, start = 0, fWT = '2') {
  const geoId = GEO[location] ?? '';
  const params = new URLSearchParams({
    keywords,
    location,
    geoId,
    f_TPR: timeFilter,
    start: String(start),
    count: '25',
  });
  if (fWT) params.set('f_WT', fWT);
  return `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?${params}`;
}

function parseJobCards(html) {
  const jobs = [];
  // Each job card is a <li> block — extract with regex (no DOM in Node)
  const cardRegex = /<li[^>]*>([\s\S]*?)<\/li>/g;
  let match;
  while ((match = cardRegex.exec(html)) !== null) {
    const card = match[1];

    // Job URL — LinkedIn job detail page
    const urlMatch = card.match(/href="(https:\/\/www\.linkedin\.com\/jobs\/view\/[^"?]+)/);
    if (!urlMatch) continue;
    const url = urlMatch[1].split('?')[0]; // strip tracking params

    // Title
    const titleMatch = card.match(/class="[^"]*base-search-card__title[^"]*"[^>]*>\s*([^<]+)\s*</);
    const title = titleMatch ? titleMatch[1].trim() : '';

    // Company
    const companyMatch = card.match(/class="[^"]*base-search-card__subtitle[^"]*"[\s\S]*?<a[^>]*>\s*([^<]+)\s*</);
    const company = companyMatch ? companyMatch[1].trim() : '';

    // Location
    const locationMatch = card.match(/class="[^"]*job-search-card__location[^"]*"[^>]*>\s*([^<]+)\s*</);
    const location = locationMatch ? locationMatch[1].trim() : '';

    // Posted date (data-search-job-posting-date attribute or datetime)
    const dateMatch = card.match(/datetime="([^"]+)"/);
    const postedDate = dateMatch ? dateMatch[1] : '';

    if (title && url) {
      jobs.push({ title, company, url, location, postedDate });
    }
  }
  return jobs;
}

async function fetchWithRetry(url, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
          'Referer': 'https://www.linkedin.com/jobs/search/',
        },
      });
      if (res.status === 429) {
        console.log(`    ⚠ Rate limited, waiting ${(i + 1) * 5}s...`);
        await new Promise(r => setTimeout(r, (i + 1) * 5000));
        continue;
      }
      if (!res.ok) return null;
      return await res.text();
    } catch (err) {
      if (i === retries - 1) return null;
      await new Promise(r => setTimeout(r, 2000));
    }
  }
  return null;
}

// ── Playwright fallback (tries WSL Windows Chrome path, then bundled Chromium) ──

async function fetchWithPlaywright(searchUrl) {
  // Check Windows-native paths first, then WSL paths
  const CHROME_PATHS = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe',
    '/mnt/c/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ];
  const chromePath = CHROME_PATHS.find(p => {
    try { return fs.existsSync(p); } catch { return false; }
  });

  const launchOpts = chromePath
    ? { executablePath: chromePath, headless: true }
    : { headless: true }; // fall back to bundled Playwright Chromium

  let browser;
  try {
    browser = await sourceBrowser(RUNTIME,chromium).launch(launchOpts);
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    });
    const page = await context.newPage();
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(2000);
    return await page.content();
  } catch {
    return null;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ── Main scan ─────────────────────────────────────────────────────────────────
// NOTE: LinkedIn's guest API does not expose external apply URLs without auth.
// Cross-portal dedup is handled by company+title fingerprinting in dedup-pipeline.mjs.

// Stop rules (first to fire wins per page):
//   1. Company flood: ≥5 cards from the same company → spam/scraper site → stop
//   2. AI Trainer flood: ≥5 cards with "AI Trainer"/"AI Labeler" in title → stop
//   3. Hard cap: broad keywords stop at start=100, specific keywords stop at start=75
async function scanSearch({ label, keywords, location, fWT = '2', cap = 'broad' }) {
  console.log(`\n  🔍 ${label}`);
  const seen = loadSeen();
  const results = [];

  const hardCapStart = cap === 'specific' ? 75 : 100; // stop BEFORE fetching this page
  let start = 0;

  while (start < hardCapStart) {
    const url = buildSearchUrl(keywords, location, start, fWT);
    let html = await fetchWithRetry(url);

    if (!html || html.trim().length < 100) {
      console.log(`    → Fetch failed, trying Playwright...`);
      html = await fetchWithPlaywright(url);
    }

    if (!html || html.trim().length < 100) {
      console.log(`    ✗ No content returned`);
      break;
    }

    const cards = parseJobCards(html);
    if (cards.length === 0) break;

    // Stop Rule 1 — Company flood
    const companyCounts = {};
    for (const c of cards) {
      const key = (c.company || '').toLowerCase().trim();
      if (key) companyCounts[key] = (companyCounts[key] || 0) + 1;
    }
    const maxCompanyCount = Math.max(0, ...Object.values(companyCounts));
    if (maxCompanyCount >= 5) {
      console.log(`    ⚠ Company flood detected (${maxCompanyCount} cards from same company) — stopping`);
      break;
    }

    // Stop Rule 2 — AI Trainer flood
    const aiTrainerCount = cards.filter(c =>
      /ai trainer|ai labeler|ai data trainer/i.test(c.title)
    ).length;
    if (aiTrainerCount >= 5) {
      console.log(`    ⚠ AI Trainer flood detected (${aiTrainerCount} cards) — stopping`);
      break;
    }

    let pageNew = 0;
    for (const job of cards) {
      if (!passesFilter(job.title, job.company)) continue;
      if (seen.has(job.url)) continue;
      seen.add(job.url);
      results.push(job);
      pageNew++;
    }

    console.log(`    Page ${start / 25 + 1}: ${cards.length} cards, ${pageNew} new matches`);
    start += 25;

    await new Promise(r => setTimeout(r, 1500 + Math.random() * 1000));
  }

  return results;
}

async function main() {
  console.log(`\nLinkedIn Job Scanner`);
  console.log(`Time range: last ${days} day(s) | Searches: ${activeSearches.length}`);
  console.log('─'.repeat(60));

  const allResults = [];

  for (const search of activeSearches) {
    try {
      const results = await scanSearch(search);
      allResults.push(...results);
    } catch (err) {
      console.log(`    ✗ Search failed (skipping): ${err.message}`);
    }
    // Polite delay between searches
    await new Promise(r => setTimeout(r, 2000 + Math.random() * 2000));
  }

  // Dedup across searches by URL, then by company+title (catches state-by-state spam)
  const urlDeduped = [...new Map(allResults.map(j => [j.url, j])).values()];
  const deduped = dedupeByCompanyTitle(urlDeduped);

  console.log(`\n${'─'.repeat(60)}`);
  console.log(`Total new matches: ${deduped.length}`);

  if (deduped.length === 0) {
    console.log('No new roles found.');
    return;
  }

  // Write to pipeline.md — LinkedIn wrapper URL is the entry point;
  // cross-portal dedup handled by company+title fingerprint in dedup-pipeline.mjs
  const pipelinePath = path.join(__dirname, 'data/pipeline.md');
  const pipelineLines = deduped.map(j =>
    `- [ ] ${j.url}  <!-- ${j.company} — ${j.title} | ${j.location} | LinkedIn -->`
  );

  const existing = fs.existsSync(pipelinePath)
    ? fs.readFileSync(pipelinePath, 'utf8')
    : '';
  fs.writeFileSync(pipelinePath, existing.trimEnd() + '\n' + pipelineLines.join('\n') + '\n');

  // Write scan history
  const historyPath = path.join(__dirname, 'data/scan-history.tsv');
  const header = !fs.existsSync(historyPath)
    ? 'url\ttitle\tcompany\tlocation\tpostedDate\tsource\tscannedAt\n'
    : '';
  const historyLines = deduped.map(j =>
    `${j.url}\t${j.title}\t${j.company}\t${j.location}\t${j.postedDate}\tLinkedIn\t${new Date().toISOString()}`
  ).join('\n');
  appendScanHistory(historyPath, header + historyLines + '\n');

  // Print summary table
  console.log('\nNew roles added to pipeline.md:\n');
  console.log('Company'.padEnd(30) + 'Title'.padEnd(45) + 'Location');
  console.log('─'.repeat(95));
  for (const j of deduped) {
    console.log(j.company.padEnd(30) + j.title.padEnd(45) + j.location);
  }

  console.log(`\n✅ ${deduped.length} roles added to data/pipeline.md`);
  console.log('Run: node check-liveness.mjs + /career-ops pipeline to evaluate and generate resumes.');
}

main().catch(error => {recordSourceFailure(RUNTIME,'scanner',error);throw error;}).catch(console.error);
