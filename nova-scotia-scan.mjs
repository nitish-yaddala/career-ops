#!/usr/bin/env node
import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * Nova Scotia Government Jobs Scanner -- HTML scraper for jobs.novascotia.ca
 *
 * Searches by keyword, parses /job/LOCATION-Title-NS-POSTAL/ID/ slugs from HTML.
 * No API, no auth, no browser needed -- static HTML from SuccessFactors search.
 * Runs alongside jobbank-scan.mjs for redundancy.
 *
 * Usage:
 *   node nova-scotia-scan.mjs [--dry-run]
 */

import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;
const PIPELINE_PATH = path.join(__dirname, 'data/pipeline.md');
const HISTORY_PATH  = path.join(__dirname, 'data/scan-history.tsv');
const APPS_PATH     = path.join(__dirname, 'data/applications.md');
const BASE_URL      = 'https://jobs.novascotia.ca';
const SOURCE        = 'nova-scotia-gov';
const DRY_RUN       = RUNTIME.args.includes('--dry-run');

const SEARCH_TERMS = (RUNTIME.source ? RUNTIME.source.resolved.queries : [
  'security engineer',
  'cybersecurity',
  'information security',
  'application security',
  'cloud security',
  'devsecops',
  'penetration',
  'network security',
  'privacy officer',
  'risk analyst',
]);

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
    'manager', 'director', 'vp', 'head of', 'vice president', 'clearance required',
    'correctional', 'court', 'parole', 'patrol', 'social worker', 'child',
    'youth', 'custodian', 'food security',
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

// Parse job links from NS HTML: /job/LOCATION-Title-NS-POSTAL/ID/
function parseJobLinks(html) {
  const jobs = [];
  const seen = new Set();
  const pat = /href="(\/job\/([^"\/]+)-NS-[A-Z0-9-]+\/(\d+)\/)/g;
  let m;
  while ((m = pat.exec(html)) !== null) {
    const id    = m[3];
    if (seen.has(id)) continue;
    seen.add(id);
    const url   = BASE_URL + m[1];
    const slug  = m[2];
    // Decode slug: HALIFAX-Senior-Security-Engineer -> title parts after first segment (city)
    const parts = decodeURIComponent(slug.replace(/\+/g, ' ')).split('-');
    // First element is usually city/location, rest is title
    const location = parts[0];
    const title    = parts.slice(1).join(' ')
                       .replace(/&amp;/g, '&')
                       .replace(/\s+/g, ' ')
                       .trim();
    jobs.push({ id, url, title, location });
  }
  return jobs;
}

async function fetchSearch(term) {
  const url = BASE_URL + '/search/?q=' + encodeURIComponent(term) + '&searchby=title';
  const res = await fetch(url, {
    headers: {
      'Accept': 'text/html,application/xhtml+xml',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept-Language': 'en-CA,en;q=0.9',
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.text();
}

async function main() {
  const today     = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log('Nova Scotia Government Jobs Scanner --', today);
  if (DRY_RUN) console.log('(DRY RUN)');

  const seen        = loadSeen();
  const seenThisRun = new Set();
  const allNew      = [];
  const historyRows = [];
  let totalFetched  = 0, dupCount = 0, titleSkip = 0, errors = 0;

  for (const term of SEARCH_TERMS) {
    let html;
    try {
      html = await fetchSearch(term);
    } catch (err) {
      console.error('  ERROR [' + term + ']: ' + err.message);
      recordSourceFailure(RUNTIME,'source operation',err);
      errors++;
      continue;
    }

    const jobs = parseJobLinks(html);
    totalFetched += jobs.length;

    for (const job of jobs) {
      if (seen.has(job.url) || seenThisRun.has(job.url)) { dupCount++; continue; }
      if (!passesFilter(job.title, job.company)) {
        titleSkip++;
        historyRows.push([job.url, job.title, 'NS-Gov', job.location, today, SOURCE + '-title_skip', scannedAt].join('\t'));
        continue;
      }
      seen.add(job.url);
      seenThisRun.add(job.url);
      allNew.push(job);
      historyRows.push([job.url, job.title, 'NS-Gov', job.location, today, SOURCE, scannedAt].join('\t'));
    }

    // Polite delay between keyword requests
    await new Promise(r => setTimeout(r, 300));
  }

  console.log('');
  console.log('Nova Scotia Scan Complete --', today);
  console.log('Total HTML results: ' + totalFetched);
  console.log('New roles:          ' + allNew.length);
  console.log('Duplicates skipped: ' + dupCount);
  console.log('Title-filtered:     ' + titleSkip);
  console.log('Fetch errors:       ' + errors);

  if (allNew.length > 0) {
    console.log('\nNew roles:');
    allNew.forEach(j => console.log('  ' + j.title.padEnd(50).slice(0,50) + ' | ' + j.location));
  }

  if (DRY_RUN) { console.log('\n(DRY RUN -- pipeline.md not updated)'); return; }

  if (allNew.length > 0) {
    let append = '\n\n# Pipeline -- Nova Scotia Government Jobs Scan ' + today + '\n\n';
    for (const j of allNew) {
      append += '- [ ] ' + j.url + '  <!-- ' + j.title + ' | Nova Scotia | NSGovJobs | ' + today + ' -->\n';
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
