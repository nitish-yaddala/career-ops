#!/usr/bin/env node
import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * Jobicy Scanner — fetches remote security jobs from the Jobicy public API.
 *
 * Jobicy aggregates jobs from Greenhouse, Ashby, Lever, and other ATS platforms
 * across all tech companies — not just tracked companies. This gives broad
 * cross-ATS coverage beyond configured company-board adapters.
 *
 * API docs: https://jobicy.com/api/v2/remote-jobs
 * No auth required. Max 50 jobs per request. Fetches USA + Canada.
 *
 * Usage: node jobicy-scan.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;

const PIPELINE_PATH  = path.join(__dirname, 'data/pipeline.md');
const HISTORY_PATH   = path.join(__dirname, 'data/scan-history.tsv');
const APPS_PATH      = path.join(__dirname, 'data/applications.md');
const JDS_DIR        = path.join(__dirname, 'jds');
const SOURCE         = 'jobicy';

const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'security engineer', 'application security', 'appsec', 'product security',
    'penetration tester', 'pentester', 'pen tester', 'red team', 'offensive security',
    'security researcher', 'security consultant', 'cloud security', 'devsecops',
    'detection engineer', 'threat engineer', 'security architect', 'infosec',
    'vulnerability', 'bug bounty', 'security analyst', 'cybersecurity engineer',
  ],
  negative: [
    'junior', 'intern', 'embedded', 'firmware', 'physical security', 'security guard',
    'ts/sci', 'top secret', 'clearance required', 'manager', 'director', 'vp ',
    'vice president', 'principal engineer', 'staff engineer', 'head of security',
    'sales', 'marketing', 'account executive', 'account manager',
  ],
});

// Jobicy uses free-text tags. Only 'security' and 'application-security' return results.
// No geo filter — apply title filter post-fetch; their geo field indicates location anyway.
const QUERIES = (RUNTIME.source ? RUNTIME.source.resolved.searches.map(s=>({tag:s.query.toLowerCase().replace(/\s+/g,'-'),geo:s.location,label:s.label})) : [
  { tag: 'security',             label: 'Security (all regions)' },
  { tag: 'application-security', label: 'Application Security' },
]);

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

async function fetchQuery({ tag, geo, label }) {
  const params = new URLSearchParams({ count: '50', tag });
  if(geo)params.set('geo',geo);
  const url = `https://jobicy.com/api/v2/remote-jobs?${params}`;
  console.log(`  Fetching ${label} ...`);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'career-ops-scanner/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  console.log(`    → ${data.jobs?.length ?? 0} raw results`);
  return data.jobs || [];
}

function slugify(str) {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log(`Jobicy Scanner — ${today}`);
  console.log('━'.repeat(50));

  fs.mkdirSync(JDS_DIR, { recursive: true });

  const seen = loadSeen();
  const seenKey = new Set();
  const allNew = [];
  const historyRows = [];
  let dupCount = 0;
  let titleSkip = 0;

  for (const query of QUERIES) {
    let jobs;
    try {
      jobs = await fetchQuery(query);
    } catch (err) {
      console.error(`  ERROR ${query.label}: ${err.message}`);
      continue;
    }

    for (const job of jobs) {
      const url     = (job.url || '').trim();
      const title   = (job.jobTitle || '').trim();
      const company = (job.companyName || '').trim();
      const geo     = (job.jobGeo || 'Remote').trim();
      const posted  = (job.pubDate || '').slice(0, 10);
      const desc    = (job.jobDescription || '').replace(/<[^>]+>/g, ' ').replace(/\s{2,}/g, '\n').trim();

      if (!url || !title) continue;

      if (seen.has(url)) { dupCount++; continue; }

      const ctKey = `${company.toLowerCase()}|${title.toLowerCase()}`;
      if (seenKey.has(ctKey)) { dupCount++; continue; }

      if (!passesFilter(title, company)) {
        titleSkip++;
        historyRows.push([url, title, company, geo, posted, SOURCE + '-skipped_title', scannedAt].join('\t'));
        continue;
      }

      seen.add(url);
      seenKey.add(ctKey);
      allNew.push({ url, title, company, geo, posted, desc });
      historyRows.push([url, title, company, geo, posted, SOURCE, scannedAt].join('\t'));
    }
  }

  console.log('\n' + '━'.repeat(50));
  console.log(`Jobicy Scan Complete — ${today}`);
  console.log(`New roles:     ${allNew.length}`);
  console.log(`Duplicates:    ${dupCount}`);
  console.log(`Title-skipped: ${titleSkip}`);

  if (allNew.length > 0) {
    console.log('\nNew Roles:');
    for (const j of allNew) {
      console.log(`  ${j.company.padEnd(28).slice(0, 28)} ${j.title.slice(0, 50)}`);
    }

    // Write JD files to jds/ so jd-fetcher doesn't need to re-fetch
    for (const j of allNew) {
      if (!j.desc) continue;
      const id = `jobicy-${slugify(j.company)}-${slugify(j.title)}`;
      const jdPath = path.join(JDS_DIR, `${id}.md`);
      if (!fs.existsSync(jdPath)) {
        const content = `# ${j.title}\n**Company:** ${j.company}\n**Location:** ${j.geo}\n**Source:** Jobicy\n**URL:** ${j.url}\n\n${j.desc}`;
        fs.writeFileSync(jdPath, content);
      }
    }

    // Write pipeline.md entries
    let append = `\n\n# Pipeline — Jobicy Scan ${today}\n\n`;
    for (const j of allNew) {
      append += `- [ ] ${j.url}  <!-- ${j.company} — ${j.title} | ${j.geo} | Jobicy -->\n`;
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
