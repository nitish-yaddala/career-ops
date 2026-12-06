#!/usr/bin/env node
import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * WorkBC Government Jobs Scanner — POST JSON API (api-jobboard.workbc.ca)
 *
 * Uses the WorkBC internal job search API discovered via browser network inspection.
 * No auth, no Playwright needed — pure fetch with JSON POST body.
 *
 * Endpoint: POST https://api-jobboard.workbc.ca/api/Search/JobSearch
 * Job URL:  https://www.workbc.ca/Jobs-Careers/BC-Job-Board/Jobs/Details/{JobId}
 *
 * Usage:
 *   node workbc-scan.mjs [--dry-run]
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
const SOURCE        = 'workbc-gov';
const DRY_RUN       = RUNTIME.args.includes('--dry-run');

const API_URL  = 'https://api-jobboard.workbc.ca/api/Search/JobSearch';
const JOB_BASE = 'https://www.workbc.ca/Jobs-Careers/BC-Job-Board/Jobs/Details/';

const SEARCH_TERMS = (RUNTIME.source ? RUNTIME.source.resolved.queries : [
  'security engineer',
  'cybersecurity',
  'information security',
  'application security',
  'cloud security',
  'network security',
  'privacy analyst',
  'devsecops',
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

async function searchJobs(keyword) {
  const body = {
    Page: 1, PageSize: 100,
    Keyword: keyword,
    SearchInField: 'all',
    SortOrder: 11,           // Sort by date (newest first)
    SearchJobSource: '0',    // All sources
    SearchIsPostingsInEnglish: true,
    SearchIsPostingsInEnglishAndFrench: false,
    // All boolean fields default false — omit for cleaner payload
    SalaryMin: '', SalaryMax: '', SalaryType: 4,
    SearchLocationDistance: -1, SearchLocations: [],
    SearchSalaryConditions: [], SearchJobEducationLevel: [],
    SearchIndustry: [], NocCode: '', SearchNocField: '',
    SearchDateSelection: 0,
  };

  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/plain, */*',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
      'Referer': 'https://www.workbc.ca/',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  const items = data.result || data.Results || data.jobs || (Array.isArray(data) ? data : []);

  return items.map(j => ({
    title:    j.Title       || j.title    || '',
    jobId:    j.JobId       || j.jobId    || j.Id || '',
    location: j.City        || j.Location || 'BC',
    employer: j.EmployerName || '',
    url:      j.JobId ? JOB_BASE + j.JobId : '',
  })).filter(j => j.title && j.url);
}

async function main() {
  const today     = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log('WorkBC Government Jobs Scanner --', today);
  if (DRY_RUN) console.log('(DRY RUN)');

  const seen        = loadSeen();
  const seenThisRun = new Set();
  const allNew      = [];
  const historyRows = [];
  let totalFetched  = 0, dupCount = 0, titleSkip = 0, errors = 0;

  for (const term of SEARCH_TERMS) {
    let jobs;
    try {
      jobs = await searchJobs(term);
    } catch (err) {
      console.error('  ERROR [' + term + ']: ' + err.message);
      recordSourceFailure(RUNTIME,'source operation',err);
      errors++;
      continue;
    }

    totalFetched += jobs.length;

    for (const job of jobs) {
      if (seen.has(job.url) || seenThisRun.has(job.url)) { dupCount++; continue; }
      if (!passesFilter(job.title, job.company)) {
        titleSkip++;
        historyRows.push([job.url, job.title, job.employer || 'WorkBC', job.location, today, SOURCE + '-title_skip', scannedAt].join('\t'));
        continue;
      }
      seen.add(job.url);
      seenThisRun.add(job.url);
      allNew.push(job);
      historyRows.push([job.url, job.title, job.employer || 'WorkBC', job.location, today, SOURCE, scannedAt].join('\t'));
    }

    await new Promise(r => setTimeout(r, 250));
  }

  console.log('');
  console.log('WorkBC Scan Complete --', today);
  console.log('Total API results: ' + totalFetched);
  console.log('New roles:         ' + allNew.length);
  console.log('Duplicates:        ' + dupCount);
  console.log('Title-filtered:    ' + titleSkip);
  console.log('Fetch errors:      ' + errors);

  if (allNew.length > 0) {
    console.log('\nNew roles:');
    allNew.forEach(j => console.log('  ' + j.title.padEnd(50).slice(0, 50) + ' | ' + j.location + (j.employer ? ' | ' + j.employer.slice(0, 30) : '')));
  }

  if (DRY_RUN) { console.log('\n(DRY RUN — pipeline.md not updated)'); return; }

  if (allNew.length > 0) {
    let append = '\n\n# Pipeline — WorkBC Government Jobs Scan ' + today + '\n\n';
    for (const j of allNew) {
      append += '- [ ] ' + j.url + '  <!-- ' + j.title + ' | BC | WorkBC | ' + today + ' -->\n';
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
