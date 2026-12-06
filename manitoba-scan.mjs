#!/usr/bin/env node
import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * Manitoba Government Jobs Scanner -- RSS feeds from jobsearch.gov.mb.ca
 *
 * Scans IT (cat 14) and Science/Engineering (cat 21) categories.
 * No auth required. Runs alongside jobbank-scan.mjs for redundancy --
 * if Job Bank has a glitch these feeds still work independently.
 *
 * Usage:
 *   node manitoba-scan.mjs [--dry-run]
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
const SOURCE        = 'manitoba-gov';
const DRY_RUN       = RUNTIME.args.includes('--dry-run');

// Categories that could contain security-relevant roles
// 14 = Information Technology, 21 = Science and Engineering
const CATEGORIES = [
  { id: 14, name: 'Information Technology' },
  { id: 21, name: 'Science and Engineering' },
];

const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'security', 'cyber', 'appsec', 'penetration', 'pentest', 'devsecops',
    'information security', 'network security', 'cloud security', 'privacy',
    'vulnerability', 'soc analyst', 'threat', 'forensic', 'incident response',
    'it security', 'data security', 'compliance', 'risk',
  ],
  negative: [
    'junior', 'intern', 'physical security', 'security guard', 'manager',
    'director', 'vp', 'head of', 'vice president', 'clearance required',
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

function parseRSS(xml) {
  const jobs = [];
  const itemPat = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemPat.exec(xml)) !== null) {
    const block = m[1];

    const titleM = block.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>/) ||
                   block.match(/<title>([\s\S]*?)<\/title>/);
    const linkM  = block.match(/<link>([\s\S]*?)<\/link>/) ||
                   block.match(/<guid>(https?[^<]+)<\/guid>/);
    const descM  = block.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/) ||
                   block.match(/<description>([\s\S]*?)<\/description>/);

    const title = titleM?.[1]?.trim() ?? '';
    const url   = linkM?.[1]?.trim() ?? '';
    const desc  = descM?.[1]?.trim() ?? '';

    if (!url || !title) continue;

    // Extract location from description HTML: <strong>Location(s)</strong>: City MB
    const locM     = desc.match(/Location[^:]*:\s*<\/strong>\s*([^<&]+)/i) ||
                     desc.match(/Location[^:]*<\/strong>:?\s*([^<&]+)/i);
    const location = locM?.[1]?.trim() || 'Manitoba';

    // Extract salary: <strong>Salary(s)</strong>: $XX,XXX.00...
    const salM    = desc.match(/Salary[^:]*:\s*<\/strong>\s*([^<&]+)/i);
    const salary  = salM?.[1]?.trim() || '';

    // Extract closing date
    const dateM   = desc.match(/Closing Date:\s*<\/strong>\s*([^<&]+)/i);
    const closing = dateM?.[1]?.trim() || '';

    jobs.push({ title, url, location, salary, closing });
  }
  return jobs;
}

async function main() {
  const today    = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log('Manitoba Government Jobs Scanner --', today);
  if (DRY_RUN) console.log('(DRY RUN)');

  const seen        = loadSeen();
  const seenThisRun = new Set();
  const allNew      = [];
  const historyRows = [];
  let totalFetched  = 0, dupCount = 0, titleSkip = 0, errors = 0;

  for (const cat of CATEGORIES) {
    const url = 'https://jobsearch.gov.mb.ca/rss/newJobPostingsFeed.rss?categoryID=' + cat.id;
    let xml;
    try {
      const res = await fetch(url, {
        headers: {
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      xml = await res.text();
    } catch (err) {
      console.error('  ERROR [' + cat.name + ']: ' + err.message);
      recordSourceFailure(RUNTIME,'source operation',err);
      errors++;
      continue;
    }

    const jobs = parseRSS(xml);
    totalFetched += jobs.length;
    console.log('  [cat ' + cat.id + ' ' + cat.name + '] fetched ' + jobs.length + ' jobs');

    for (const job of jobs) {
      if (seen.has(job.url) || seenThisRun.has(job.url)) { dupCount++; continue; }
      if (!passesFilter(job.title, job.company)) {
        titleSkip++;
        historyRows.push([job.url, job.title, 'MB-Gov', job.location, today, SOURCE + '-title_skip', scannedAt].join('\t'));
        continue;
      }
      seen.add(job.url);
      seenThisRun.add(job.url);
      allNew.push(job);
      historyRows.push([job.url, job.title, 'MB-Gov', job.location, today, SOURCE, scannedAt].join('\t'));
    }
  }

  console.log('');
  console.log('Manitoba Scan Complete --', today);
  console.log('Total RSS results:  ' + totalFetched);
  console.log('New roles:          ' + allNew.length);
  console.log('Duplicates skipped: ' + dupCount);
  console.log('Title-filtered:     ' + titleSkip);
  console.log('Fetch errors:       ' + errors);

  if (allNew.length > 0) {
    console.log('\nNew roles:');
    allNew.forEach(j => console.log('  ' + j.title.padEnd(50).slice(0,50) + ' | ' + j.location + (j.salary ? ' | ' + j.salary.slice(0,30) : '')));
  }

  if (DRY_RUN) { console.log('\n(DRY RUN -- pipeline.md not updated)'); return; }

  if (allNew.length > 0) {
    let append = '\n\n# Pipeline -- Manitoba Government Jobs Scan ' + today + '\n\n';
    for (const j of allNew) {
      append += '- [ ] ' + j.url + '  <!-- ' + j.title + ' | Manitoba | JobsearchMB | ' + today + ' -->\n';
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
