import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * iSecJobs Scanner — scrapes isecjobs.com (formerly infosec-jobs.com, 301 redirect).
 * Server-rendered HTML, no JS required. ~50 results/page, 22K+ listings.
 *
 * Usage:
 *   node isecjobs-scan.mjs
 *   node isecjobs-scan.mjs --dry-run
 */

import fs from 'fs';
import { appendScanHistory } from './lib/scan-history.mjs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;

const SOURCE       = 'isecjobs';
const BASE_URL     = 'https://isecjobs.com';
const DRY_RUN      = RUNTIME.args.includes('--dry-run');
const MAX_PAGES    = 5;

const PIPELINE_PATH     = path.join(__dirname, 'data/pipeline.md');
const HISTORY_PATH      = path.join(__dirname, 'data/scan-history.tsv');
const APPS_PATH         = path.join(__dirname, 'data/applications.md');
const FINGERPRINTS_PATH = path.join(__dirname, 'data/job-fingerprints.md');

// Search buckets — each maps to a search URL on isecjobs.com
const SEARCHES = (RUNTIME.source ? RUNTIME.source.resolved.searches.map(s=>({q:encodeURIComponent(s.query),l:encodeURIComponent(s.location)})) : [
  { q: 'security+engineer',    l: 'united+states' },
  { q: 'application+security', l: 'united+states' },
  { q: 'penetration+tester',   l: 'united+states' },
  { q: 'red+team',             l: 'united+states' },
  { q: 'offensive+security',   l: 'united+states' },
  { q: 'appsec',               l: 'united+states' },
]);

const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'security engineer', 'application security', 'appsec', 'product security',
    'penetration tester', 'pentester', 'red team', 'offensive security',
    'security researcher', 'security consultant', 'cloud security',
    'devsecops', 'detection engineer', 'threat engineer', 'incident response',
    'trust and safety', 'vulnerability',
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

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cache-Control': 'no-cache',
};

function passesFilter(title, company = "") {
  if (RUNTIME.source) return sourceMatches(RUNTIME, title, company);
  const t = title.toLowerCase();
  if (!TITLE_FILTER.positive.some(k => t.includes(k))) return false;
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
    for (const line of fs.readFileSync(fp, 'utf8').split('\n')) {
      const matches = line.match(/https?:\/\/[^\s|)\]"<,]+/g);
      if (matches) matches.forEach(u => seen.add(normalizeUrl(u)));
    }
  }
  return seen;
}

async function fetchHtml(url) {
  try {
    const res = await fetch(url, { headers: BROWSER_HEADERS });
    if (!res.ok) { console.log(`    HTTP ${res.status} — ${url}`); return null; }
    return await res.text();
  } catch (err) {
    console.log(`    Fetch error: ${err.message}`);
    return null;
  }
}

function extractJobs(html, pageUrl) {
  const jobs = [];
  const seen = new Set();

  // iSecJobs job detail URLs: /job/{slug}/
  const linkRe = /href="(\/job\/[^"?#]+\/)"/g;
  let m;
  while ((m = linkRe.exec(html)) !== null) {
    const href = m[1];
    const url  = `${BASE_URL}${href}`;
    const norm = normalizeUrl(url);
    if (seen.has(norm)) continue;
    seen.add(norm);

    // Extract title from nearby text — isecjobs renders <h2> or <h3> inside job card
    const ctx = html.slice(Math.max(0, m.index - 800), m.index + 400);
    const titleMatch = ctx.match(/<h[23][^>]*>\s*([^<]{5,100})\s*<\/h[23]>/)
                    ?? ctx.match(/class="[^"]*job[^"]*title[^"]*"[^>]*>\s*([^<]{5,100})\s*</)
                    ?? ctx.match(/title="([^"]{5,100})"/)
                    ?? ctx.match(/<a[^>]+href="[^"]*\/job\/[^"]*"[^>]*>\s*([^<]{5,100})\s*<\/a>/);

    const title = titleMatch ? titleMatch[1].replace(/&amp;/g, '&').replace(/&#8211;/g, '–').trim() : '';
    if (!title) continue;

    const companyMatch = ctx.match(/class="[^"]*company[^"]*"[^>]*>\s*([^<]{2,80})\s*</)
                      ?? ctx.match(/employer[^>]*>\s*([^<]{2,60})\s*</);
    const company = companyMatch ? companyMatch[1].trim() : '';

    const locMatch = ctx.match(/class="[^"]*location[^"]*"[^>]*>\s*([^<]{2,60})\s*</)
                  ?? ctx.match(/class="[^"]*city[^"]*"[^>]*>\s*([^<]{2,60})\s*</);
    const location = locMatch ? locMatch[1].trim() : 'Unknown';

    jobs.push({ title, company, location, url: norm });
  }

  return jobs;
}

async function scanSearch(search) {
  const jobs = [];
  const seenOnThisSearch = new Set();

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `${BASE_URL}/?s=${search.q}&l=${search.l}${page > 1 ? `&page=${page}` : ''}`;
    console.log(`    Fetching: ${url}`);
    const html = await fetchHtml(url);
    if (!html) break;

    const pageJobs = extractJobs(html, url);
    if (pageJobs.length === 0) break;

    let newOnPage = 0;
    for (const j of pageJobs) {
      if (seenOnThisSearch.has(j.url)) continue;
      seenOnThisSearch.add(j.url);
      jobs.push(j);
      newOnPage++;
    }

    console.log(`      Page ${page}: ${pageJobs.length} found, ${newOnPage} unique`);
    if (newOnPage === 0) break; // duplicate page — stop
    await new Promise(r => setTimeout(r, 500));
  }

  return jobs;
}

function writeOutputs(jobs) {
  const today = new Date().toISOString().split('T')[0];
  const header  = `\n\n# Pipeline — iSecJobs Scan ${today}\n\n`;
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

async function main() {
  console.log('\niSecJobs Scanner');
  console.log('─'.repeat(60));
  if (DRY_RUN) console.log('Mode: dry-run');

  const seen = loadSeen();
  const allRaw = [];

  for (const search of SEARCHES) {
    console.log(`\n  Search: s=${search.q} l=${search.l}`);
    const jobs = await scanSearch(search);
    allRaw.push(...jobs);
    await new Promise(r => setTimeout(r, 800));
  }

  // Dedup across searches + existing pipeline
  const newJobs = [];
  const deduped = new Set();
  for (const job of allRaw) {
    if (!job.title || !job.url) continue;
    if (deduped.has(job.url)) continue;
    deduped.add(job.url);
    if (!passesFilter(job.title, job.company)) continue;
    if (seen.has(job.url)) continue;
    newJobs.push(job);
  }

  console.log(`\n  Raw scraped: ${allRaw.length} | After dedup+filter: ${newJobs.length} new roles`);
  console.log('─'.repeat(60));

  if (newJobs.length === 0) { console.log('No new roles found.'); return; }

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
