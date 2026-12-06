#!/usr/bin/env node
import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * RemoteOK Scanner — fetches remote security jobs from the RemoteOK public JSON API.
 *
 * API: https://remoteok.com/api?tag=security
 * No auth required. Returns JSON array (first element is a legal notice, skip it).
 *
 * Usage: node remoteok-scan.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;

const PIPELINE_PATH = path.join(__dirname, 'data/pipeline.md');
const HISTORY_PATH  = path.join(__dirname, 'data/scan-history.tsv');
const APPS_PATH     = path.join(__dirname, 'data/applications.md');
const SOURCE        = 'remoteok';

const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'security engineer', 'application security', 'appsec', 'product security',
    'penetration tester', 'pentester', 'red team', 'offensive security',
    'security researcher', 'security consultant', 'cloud security', 'devsecops',
    'detection engineer', 'threat engineer', 'security architect', 'infosec',
    'vulnerability', 'security analyst', 'cybersecurity', 'soc engineer',
    'network security',
  ],
  negative: [
    'junior', 'intern', 'embedded', 'firmware', 'physical security', 'security guard',
    'ts/sci', 'top secret', 'clearance required', 'manager', 'director', 'vp ',
    'vice president', 'principal engineer', 'staff engineer', 'head of',
    'sales', 'marketing', 'account executive',
  ],
});

function loadSeen() {
  const seen = new Set();
  for (const filePath of [HISTORY_PATH, PIPELINE_PATH, APPS_PATH]) {
    if (!fs.existsSync(filePath)) continue;
    for (const line of fs.readFileSync(filePath, 'utf8').split('\n')) {
      const m = line.match(/https?:\/\/[^\s|<\t]+/);
      if (m) seen.add(m[0].trim());
    }
  }
  return seen;
}

function passesFilter(title, company = "") {
  if (RUNTIME.source) return sourceMatches(RUNTIME, title, company);
  const t = title.toLowerCase();
  return TITLE_FILTER.positive.some(k => t.includes(k)) &&
        !TITLE_FILTER.negative.some(k => t.includes(k));
}

async function fetchTag(tag) {
  const url = `https://remoteok.com/api?tag=${encodeURIComponent(tag)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 career-ops-scanner/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data) ? data.slice(1) : []);  // skip first element (legal notice)
}

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log(`RemoteOK Scanner — ${today}`);
  console.log('━'.repeat(50));

  const seen = loadSeen();
  const seenKey = new Set();
  const allNew = [];
  const historyRows = [];
  let dupCount = 0;
  let titleSkip = 0;

  let rawJobs = [];
  try {
    console.log('  Fetching security tag ...');
    for(const tag of (RUNTIME.source ? RUNTIME.source.resolved.queries.map(q=>q.toLowerCase().replace(/\s+/g,'-')) : ['security'])) rawJobs.push(...await fetchTag(tag));
    console.log(`    → ${rawJobs.length} raw results`);
  } catch (err) {
    console.error(`  ERROR: ${err.message}`);
    process.exit(1);
  }

  for (const job of rawJobs) {
    // RemoteOK fields: position, company, url, date, tags[], description
    const url     = (job.url || '').trim();
    const title   = (job.position || '').trim();
    const company = (job.company || '').trim();
    const posted  = (job.date || '').slice(0, 10);

    if (!url || !title) continue;

    // Normalize URL — RemoteOK sometimes uses http, prefer https
    const normalUrl = url.replace(/^http:\/\//, 'https://');

    if (seen.has(normalUrl) || seen.has(url)) { dupCount++; continue; }

    const ctKey = `${company.toLowerCase()}|${title.toLowerCase()}`;
    if (seenKey.has(ctKey)) { dupCount++; continue; }

    if (!passesFilter(title, company)) {
      titleSkip++;
      historyRows.push([normalUrl, title, company, 'Remote', posted, SOURCE + '-skipped_title', scannedAt].join('\t'));
      continue;
    }

    seen.add(normalUrl);
    seenKey.add(ctKey);
    allNew.push({ url: normalUrl, title, company, posted });
    historyRows.push([normalUrl, title, company, 'Remote', posted, SOURCE, scannedAt].join('\t'));
  }

  console.log('\n' + '━'.repeat(50));
  console.log(`RemoteOK Scan Complete — ${today}`);
  console.log(`New roles:     ${allNew.length}`);
  console.log(`Duplicates:    ${dupCount}`);
  console.log(`Title-skipped: ${titleSkip}`);

  if (allNew.length > 0) {
    console.log('\nNew Roles:');
    for (const j of allNew) {
      console.log(`  ${j.company.padEnd(28).slice(0, 28)} ${j.title.slice(0, 50)}`);
    }

    let append = `\n\n# Pipeline — RemoteOK Scan ${today}\n\n`;
    for (const j of allNew) {
      append += `- [ ] ${j.url}  <!-- ${j.company} — ${j.title} | Remote | RemoteOK -->\n`;
    }
    fs.appendFileSync(PIPELINE_PATH, append);
    console.log(`\n✓ Written ${allNew.length} roles to pipeline.md`);
  }

  if (historyRows.length > 0) {
    const needsHeader = !fs.existsSync(HISTORY_PATH) || fs.readFileSync(HISTORY_PATH, 'utf8').trim() === '';
    const header = needsHeader ? 'url\ttitle\tcompany\tlocation\tpostedDate\tsource\tscannedAt\n' : '';
    fs.appendFileSync(HISTORY_PATH, '\n' + header + historyRows.join('\n'));
  }
}

main().catch(error => {recordSourceFailure(RUNTIME,'scanner',error);throw error;}).catch(err => { console.error('Fatal:', err); process.exit(1); });
