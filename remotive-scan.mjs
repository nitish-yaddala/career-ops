import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment, sourceLocationMatches } from './lib/runtime-context.mjs';
/**
 * Remotive Scanner — fetches jobs from the Remotive public JSON API (no auth).
 * Covers software-dev and devops-sysadmin categories.
 *
 * Usage: node remotive-scan.mjs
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

// Correct Remotive category slugs (from /api/remote-jobs/categories).
// Also fetch with no category to catch anything not tagged.
const CATEGORIES = RUNTIME.source ? RUNTIME.source.resolved.searches.map(search=>({slug:"",label:search.label,query:search.query,location:search.location})) : [
  { slug: 'software-development', label: 'Software Development' },
  { slug: 'devops',               label: 'DevOps/SysAdmin' },
  { slug: '',                     label: 'All (no category filter)' },
];

const SOURCE = 'remotive';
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

// ── Fetch ─────────────────────────────────────────────────────────────────────

async function fetchCategory(slug, label, query) {
  const params = new URLSearchParams({ limit: '500' });
  if (slug) params.set('category', slug);
  if (query) params.set('search',query);
  const url = `https://remotive.com/api/remote-jobs?${params}`;
  console.log(`  Fetching ${label} ...`);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'career-ops-scanner/1.0' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const data = await res.json();
  const jobs = data.jobs || [];
  console.log(`    → ${jobs.length} raw results`);
  return jobs;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log(`Remotive Scanner — ${today}`);
  console.log('━'.repeat(50));

  const seen = loadSeen();
  const seenCompanyTitle = new Set(); // dedup same role posted multiple times

  const allNew     = [];
  const historyRows = [];
  let dupCount = 0;
  let titleSkip = 0;

  for (const cat of CATEGORIES) {
    let jobs;
    try {
      jobs = await fetchCategory(cat.slug, cat.label, cat.query);
    } catch (err) {
      console.error(`  ERROR fetching ${cat.label}: ${err.message}`);
      continue;
    }

    for (const job of jobs) {
      const url      = (job.url || '').trim();
      const title    = (job.title || '').trim();
      const company  = (job.company_name || '').trim();
      const location = (job.candidate_required_location || 'Remote').trim();
      const posted   = (job.publication_date || '').slice(0, 10);
      if(!sourceLocationMatches(RUNTIME,location,cat.location))continue;

      if (!url || !title) continue;

      // Dedup by URL
      if (seen.has(url)) {
        dupCount++;
        historyRows.push([url, title, company, location, posted, SOURCE, scannedAt].join('\t'));
        continue;
      }

      // Dedup by company+title within this run
      const ctKey = `${company.toLowerCase()}|${title.toLowerCase()}`;
      if (seenCompanyTitle.has(ctKey)) {
        dupCount++;
        continue;
      }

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
    }
  }

  // ── Summary ──────────────────────────────────────────────────────────────────

  console.log('\n' + '━'.repeat(50));
  console.log(`Remotive Scan Complete — ${today}`);
  console.log('━'.repeat(50));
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
    let append = `\n\n# Pipeline — Remotive Scan ${today}\n\n`;
    for (const j of allNew) {
      append += `- [ ] ${j.url}  <!-- ${j.company} — ${j.title} | ${j.location} | Remotive -->\n`;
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
