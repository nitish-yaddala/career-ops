import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * Dice.com Scanner — uses the Dice Next.js RSC (React Server Component) endpoint
 * to scrape job listings without requiring the now-defunct job-api.dice.com.
 *
 * The RSC endpoint returns structured JSON fragments embedded in the page payload.
 * We parse those fragments to extract job data.
 *
 * Usage: node dice-scan.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;

// ── Config ────────────────────────────────────────────────────────────────────

const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'security engineer', 'application security', 'appsec', 'product security',
    'penetration tester', 'pentester', 'red team', 'offensive security',
    'security researcher', 'security consultant', 'cloud security',
    'devsecops', 'detection engineer', 'threat engineer',
  ],
  negative: [
    'junior', 'intern', 'embedded', 'firmware', 'physical security',
    'security guard', 'ts/sci', 'top secret', 'clearance', 'salesforce',
    'ai trainer', 'analyst', 'manager', 'director', 'vp', 'principal',
    'staff', 'head of',
  ],
});

const QUERIES = (RUNTIME.source ? RUNTIME.source.resolved.queries : [
  'application security engineer',
  'product security engineer',
  'penetration tester',
  'cloud security engineer',
  'devsecops engineer',
  'offensive security engineer',
  'red team engineer',
]);

const SOURCE = 'dice';
const PAGE_SIZE = 20;   // Dice RSC reliably returns 20-22 per page
const MAX_PAGES = 5;    // cap per query to avoid blowing through too many pages
const BASE_DIR = __dirname;
const PIPELINE_PATH = path.join(BASE_DIR, 'data/pipeline.md');
const HISTORY_PATH  = path.join(BASE_DIR, 'data/scan-history.tsv');
const APPS_PATH     = path.join(BASE_DIR, 'data/applications.md');

// ── Dedup ─────────────────────────────────────────────────────────────────────

function loadSeen() {
  const seen = new Set();

  if (fs.existsSync(HISTORY_PATH)) {
    for (const line of fs.readFileSync(HISTORY_PATH, 'utf8').split('\n').slice(1)) {
      const url = line.split('\t')[0]?.trim();
      if (url) seen.add(url);
    }
  }
  if (fs.existsSync(PIPELINE_PATH)) {
    for (const line of fs.readFileSync(PIPELINE_PATH, 'utf8').split('\n')) {
      const m = line.match(/https?:\/\/[^\s|<]+/);
      if (m) seen.add(m[0].trim());
    }
  }
  if (fs.existsSync(APPS_PATH)) {
    for (const line of fs.readFileSync(APPS_PATH, 'utf8').split('\n')) {
      const m = line.match(/https?:\/\/[^\s|<]+/);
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
  return hasPositive && !hasNegative;
}

// ── RSC Fetch & Parse ─────────────────────────────────────────────────────────

/**
 * Fetch one page of Dice RSC results and parse out the embedded job objects.
 *
 * Dice's Next.js app returns an RSC text/x-component stream. Job data is
 * embedded as JSON fragments in that stream. We extract them via regex.
 */
async function fetchDicePage(query, page, location = "United States") {
  const params = new URLSearchParams({
    q: query,
    location,
    pageSize: String(PAGE_SIZE),
    page: String(page),
  });
  const url = `https://www.dice.com/jobs?${params}`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': 'text/x-component',
      'rsc': '1',
      'Referer': 'https://www.dice.com/jobs',
    },
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const text = await res.text();
  return parseRscJobs(text);
}

/**
 * Parse job objects out of an RSC stream.
 * Job objects are embedded inline: {"id":"<hash>","guid":"<uuid>","detailsPageUrl":"...","companyName":"...",...}
 */
function parseRscJobs(rscText) {
  const jobs = [];
  // RSC protocol: each line starts with N: where N is a number or letter, then the payload
  for (const line of rscText.split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx < 0 || colonIdx > 5) continue;
    const payload = line.slice(colonIdx + 1);
    if (!payload.includes('companyName')) continue;

    // Extract individual job objects — they end before [ or { of a new array/object
    // Pattern: {"id":"<32+ hex chars or guid>", ...}
    const re = /\{"id":"[0-9a-f-]{32,}".*?\}(?=,[\[{]|\]|$)/g;
    let m;
    while ((m = re.exec(payload)) !== null) {
      try {
        const obj = JSON.parse(m[0]);
        if (obj.companyName && (obj.title || obj.jobTitle)) {
          jobs.push(obj);
        }
      } catch {
        // ignore parse errors
      }
    }
  }
  return jobs;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log(`Dice Scanner — ${today}`);
  console.log('━'.repeat(50));

  const seen = loadSeen();
  const seenCompanyTitle = new Set();

  const allNew     = [];
  const historyRows = [];
  let dupCount   = 0;
  let titleSkip  = 0;

  for (const search of (RUNTIME.source ? RUNTIME.source.resolved.searches : QUERIES.map(query=>({query,location:"United States"})))) {
    const query=search.query;
    console.log(`\n  Query: "${query}"`);
    let totalFound = 0;

    for (let page = 1; page <= MAX_PAGES; page++) {
      let jobs;
      try {
        jobs = await fetchDicePage(query, page, search.location);
      } catch (err) {
        console.error(`    Error page ${page}: ${err.message}`);
        break;
      }

      if (jobs.length === 0) {
        console.log(`    Page ${page}: 0 results — stopping`);
        break;
      }

      totalFound += jobs.length;
      let pageNew = 0;

      for (const job of jobs) {
        const title   = (job.title || job.jobTitle || '').trim();
        const company = (job.companyName || '').trim();
        const loc     = job.jobLocation?.displayName || job.jobLocation?.city || 'United States';
        const isRemote = job.isRemote || (job.workplaceTypes || []).some(t => t.toLowerCase() === 'remote');
        const location = isRemote ? `Remote / ${loc}` : loc;
        const posted   = (job.postedDate || '').slice(0, 10);
        const url      = (job.detailsPageUrl || '').trim() || `https://www.dice.com/job-detail/${job.guid}`;

        if (!url || !title) continue;

        // Dedup by URL
        if (seen.has(url)) { dupCount++; continue; }

        // Dedup by company+title within run
        const ctKey = `${company.toLowerCase()}|${title.toLowerCase()}`;
        if (seenCompanyTitle.has(ctKey)) { dupCount++; continue; }

        // Title filter
        if (!passesFilter(title, company)) {
          titleSkip++;
          historyRows.push([url, title, company, location, posted, SOURCE + '-skipped_title', scannedAt].join('\t'));
          continue;
        }

        seen.add(url);
        seenCompanyTitle.add(ctKey);
        allNew.push({ url, title, company, location, posted });
        historyRows.push([url, title, company, location, posted, SOURCE, scannedAt].join('\t'));
        pageNew++;
      }

      console.log(`    Page ${page}: ${jobs.length} raw → ${pageNew} new`);

      if (jobs.length < PAGE_SIZE) break; // last page
      await new Promise(r => setTimeout(r, 600));
    }

    console.log(`    Total raw for "${query}": ${totalFound}`);
    await new Promise(r => setTimeout(r, 800));
  }

  // ── Summary ──────────────────────────────────────────────────────────────────

  console.log('\n' + '━'.repeat(50));
  console.log(`Dice Scan Complete — ${today}`);
  console.log('━'.repeat(50));
  console.log(`Queries run:   ${QUERIES.length}`);
  console.log(`New roles:     ${allNew.length}`);
  console.log(`Duplicates:    ${dupCount}`);
  console.log(`Title-skipped: ${titleSkip}`);

  if (allNew.length > 0) {
    console.log('\n## New Roles Found\n');
    console.log('Company'.padEnd(30) + 'Title'.padEnd(50) + 'Location'.padEnd(25) + 'URL');
    console.log('-'.repeat(130));
    for (const j of allNew) {
      console.log(
        j.company.padEnd(30).slice(0, 30) +
        j.title.padEnd(50).slice(0, 50) +
        j.location.padEnd(25).slice(0, 25) +
        j.url
      );
    }
  } else {
    console.log('\nNo new roles found.');
  }

  // ── Write pipeline.md ────────────────────────────────────────────────────────

  if (allNew.length > 0) {
    let append = `\n\n# Pipeline — Dice Scan ${today}\n\n`;
    for (const j of allNew) {
      append += `- [ ] ${j.url}  <!-- ${j.company} — ${j.title} | ${j.location} | Dice -->\n`;
    }
    fs.appendFileSync(PIPELINE_PATH, append);
    console.log(`\n✓ Written ${allNew.length} roles to pipeline.md`);
  }

  // ── Write scan-history.tsv ────────────────────────────────────────────────────

  if (historyRows.length > 0) {
    const needsHeader = !fs.existsSync(HISTORY_PATH) || fs.readFileSync(HISTORY_PATH, 'utf8').trim() === '';
    const header = needsHeader ? 'url\ttitle\tcompany\tlocation\tpostedDate\tsource\tscannedAt\n' : '';
    fs.appendFileSync(HISTORY_PATH, '\n' + header + historyRows.join('\n'));
    console.log(`✓ Written ${historyRows.length} rows to scan-history.tsv`);
  }
}

main().catch(error => {recordSourceFailure(RUNTIME,'scanner',error);throw error;}).catch(err => { console.error('Fatal:', err); process.exit(1); });
