#!/usr/bin/env node
import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * New Brunswick Government Jobs Scanner — HTML scraper for ere.gnb.ca
 *
 * GNB e-Recruitment (ere.gnb.ca) is an ASP.NET WebForms site.
 * Job titles and competition IDs are in the HTML table — no Playwright needed.
 * Each row: <td><a doPostBack>Title</a></td><td>CompetitionID</td><td>Dept</td><td>Location</td>
 * Job URL: ere.gnb.ca/competition.aspx?lang=E&ID={competitionId}
 *
 * Usage:
 *   node nb-scan.mjs [--dry-run]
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
const SOURCE        = 'nb-gov';
const DRY_RUN       = RUNTIME.args.includes('--dry-run');

const LIST_URL = 'https://www.ere.gnb.ca/competition.aspx?lang=E&t=Y';
const JOB_BASE = 'https://www.ere.gnb.ca/competition.aspx?lang=E&ID=';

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

// Parse the competition list HTML — each <tr> has: title link | competition ID | dept | location | date
function parseCompetitions(html) {
  const jobs = [];
  // Match rows that have both a doPostBack title link and a competition ID cell
  const rowPat = /<td><a[^>]+doPostBack[^>]+>([^<]+)<\/a><\/td><td[^>]*>([\s\S]*?)<\/td><td[^>]*>([\s\S]*?)<\/td><td[^>]*>([\s\S]*?)<\/td>/g;
  let m;
  while ((m = rowPat.exec(html)) !== null) {
    const title = m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim();
    const id    = m[2].trim().replace(/&nbsp;/g, '').trim();
    const dept  = m[3].trim();
    const loc   = m[4].trim().replace(/&nbsp;/g, '').trim() || 'New Brunswick';

    // Skip rows without a usable competition ID
    if (!id || id === 'N/A' || id === '') continue;

    const url = JOB_BASE + encodeURIComponent(id);
    jobs.push({ title, id, url, location: loc, dept });
  }
  return jobs;
}

async function main() {
  const today     = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log('New Brunswick Government Jobs Scanner --', today);
  if (DRY_RUN) console.log('(DRY RUN)');

  let html;
  try {
    const res = await fetch(LIST_URL, {
      headers: {
        'Accept': 'text/html,application/xhtml+xml',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-CA,en;q=0.9',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    html = await res.text();
  } catch (err) {
    console.error('Fetch error:', err.message);
    process.exit(1);
  }

  const seen        = loadSeen();
  const seenThisRun = new Set();
  const allNew      = [];
  const historyRows = [];
  let dupCount = 0, titleSkip = 0;

  const jobs = parseCompetitions(html);
  console.log('Total competitions on page: ' + jobs.length);

  for (const job of jobs) {
    if (seen.has(job.url) || seenThisRun.has(job.url)) { dupCount++; continue; }
    if (!passesFilter(job.title, job.company)) {
      titleSkip++;
      historyRows.push([job.url, job.title, 'NB-Gov', job.location, today, SOURCE + '-title_skip', scannedAt].join('\t'));
      continue;
    }
    seen.add(job.url);
    seenThisRun.add(job.url);
    allNew.push(job);
    historyRows.push([job.url, job.title, 'NB-Gov', job.location, today, SOURCE, scannedAt].join('\t'));
  }

  console.log('');
  console.log('New Brunswick Scan Complete --', today);
  console.log('New roles:      ' + allNew.length);
  console.log('Duplicates:     ' + dupCount);
  console.log('Title-filtered: ' + titleSkip);

  if (allNew.length > 0) {
    console.log('\nNew roles:');
    allNew.forEach(j => console.log('  ' + j.title.padEnd(50).slice(0, 50) + ' | ' + j.location));
  }

  if (DRY_RUN) { console.log('\n(DRY RUN — pipeline.md not updated)'); return; }

  if (allNew.length > 0) {
    let append = '\n\n# Pipeline — New Brunswick Government Jobs Scan ' + today + '\n\n';
    for (const j of allNew) {
      append += '- [ ] ' + j.url + '  <!-- ' + j.title + ' | New Brunswick | GNB | ' + today + ' -->\n';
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
