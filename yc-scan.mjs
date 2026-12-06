import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * YC Work at a Startup Scanner — YC-backed companies only.
 *
 * Approach A: Public search endpoint with Accept: application/json
 * Approach B: HTML parse of job cards
 * Approach C: Algolia search API (app ID/key from page source)
 *
 * Usage: node yc-scan.mjs
 */

import fs from 'fs';
import { appendScanHistory } from './lib/scan-history.mjs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;

// ── Config ────────────────────────────────────────────────────────────────────

const SOURCE = 'yc-workatastartup';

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
    'staff', 'head of', 'distinguished',
  ],
});

const SEARCH_QUERIES = RUNTIME.source ? RUNTIME.source.resolved.queries : [
  'security engineer',
  'application security',
  'product security',
  'penetration tester',
  'devsecops',
];

const BASE_DIR = __dirname;
const PIPELINE_PATH     = path.join(BASE_DIR, 'data/pipeline.md');
const HISTORY_PATH      = path.join(BASE_DIR, 'data/scan-history.tsv');
const APPS_PATH         = path.join(BASE_DIR, 'data/applications.md');
const FINGERPRINTS_PATH = path.join(BASE_DIR, 'data/job-fingerprints.md');

// ── Dedup ─────────────────────────────────────────────────────────────────────

function loadSeen() {
  const seen = new Set();
  for (const filePath of [HISTORY_PATH, PIPELINE_PATH, APPS_PATH, FINGERPRINTS_PATH]) {
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, 'utf8').split('\n');
    const start = filePath === HISTORY_PATH ? 1 : 0;
    for (const line of lines.slice(start)) {
      const matches = line.match(/https?:\/\/[^\s|)\]"<,]+/g);
      if (matches) matches.forEach(u => seen.add(u.trim().split('?')[0]));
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

function dedupeByCompanyTitle(jobs) {
  const seen = new Map();
  return jobs.filter(j => {
    const key = `${(j.company || '').toLowerCase().trim()}|||${(j.title || '').toLowerCase().trim()}`;
    if (seen.has(key)) return false;
    seen.set(key, true);
    return true;
  });
}

// ── HTTP helpers ──────────────────────────────────────────────────────────────

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

async function fetchText(url, headers = {}) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html', ...headers },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function fetchJson(url, opts = {}) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Accept: 'application/json', ...opts.headers },
      method: opts.method ?? 'GET',
      body: opts.body,
    });
    if (!res.ok) return null;
    const text = await res.text();
    try { return JSON.parse(text); } catch { return null; }
  } catch {
    return null;
  }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function makeJobUrl(id) {
  return `https://www.workatastartup.com/jobs/${id}`;
}

// ── Approach A: Inertia.js data-page attribute (primary approach) ─────────────
//
// YC's workatastartup.com uses Inertia.js (Rails + React). The server renders
// all page props as JSON in a data-page="" attribute on <div id="app">.
// The props.jobs array contains the full job listing with id, title, companyName,
// location, applyUrl. No auth required — this is the public jobs page.

function parseInertiaJobs(html) {
  if (!html) return [];

  // YC uses Inertia.js — all page data is in data-page="..." on the root div.
  // The attribute value is HTML-encoded (&quot; for ", &amp; for &).
  // The closing quote is followed by " " (space + next attribute) not ">".
  // We scan character-by-character to find the true attribute boundary.
  const markerIdx = html.indexOf('data-page="');
  if (markerIdx < 0) return [];

  const valueStart = markerIdx + 'data-page="'.length;
  let valueEnd = -1;
  for (let i = valueStart; i < html.length; i++) {
    if (html[i] === '"' && (html[i + 1] === ' ' || html[i + 1] === '>')) {
      valueEnd = i;
      break;
    }
  }
  if (valueEnd < 0) return [];

  try {
    const raw = html.slice(valueStart, valueEnd);
    const json = raw
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');

    const data = JSON.parse(json);
    const jobs = data?.props?.jobs ?? [];
    if (!Array.isArray(jobs)) return [];

    return jobs.map(j => ({
      title: j.title ?? '',
      company: j.companyName ?? '',
      location: j.location ?? 'Remote',
      url: (j.applyUrl ?? makeJobUrl(j.id ?? '')).split('?')[0],
      postedDate: j.createdAt ?? '',
    })).filter(j => j.title && j.url);
  } catch {
    return [];
  }
}

async function approachA() {
  console.log('  Approach A: Inertia.js page props (primary)');
  const results = [];

  // The base /jobs page returns ~25-30 most recent jobs across all roles.
  // YC doesn't support server-side keyword filtering without auth.
  // We fetch the main page + a few role-specific pages if they exist.
  const urls = [
    'https://www.workatastartup.com/jobs',
    'https://www.workatastartup.com/jobs?role=security',
    'https://www.workatastartup.com/jobs?role=be',  // backend sometimes includes security
  ];

  for (const url of urls) {
    const html = await fetchText(url);
    if (html) {
      const jobs = parseInertiaJobs(html);
      console.log(`    ${url} -> ${jobs.length} jobs in page props`);
      results.push(...jobs);
    }
    await sleep(1000 + Math.random() * 500);
  }

  return results;
}

// ── Approach B: Additional company/batch pages ────────────────────────────────
// YC lists companies by batch. We fetch batch pages and extract their job listings.
// This is a secondary approach if the main /jobs page returns too few results.

async function approachB() {
  console.log('  Approach B: Recent batch job pages');
  const results = [];

  // YC batches — recent ones tend to have active hiring
  const batchPages = [
    'https://www.workatastartup.com/jobs?batch=W25',
    'https://www.workatastartup.com/jobs?batch=S24',
    'https://www.workatastartup.com/jobs?batch=W24',
  ];

  for (const url of batchPages) {
    const html = await fetchText(url);
    if (html) {
      const jobs = parseInertiaJobs(html);
      console.log(`    ${url} -> ${jobs.length} jobs`);
      results.push(...jobs);
    }
    await sleep(1000 + Math.random() * 500);
  }

  return results;
}

// ── Approach C: Algolia (domain-restricted) ───────────────────────────────────
// YC embeds Algolia credentials (app=45BWZJ1SGC) in the page, but the API key
// has restrictIndices and is domain-restricted to workatastartup.com.
// External requests return 403 Invalid Application-ID or API key.
// This approach is documented but returns empty rather than erroring.

async function approachC() {
  console.log('  Approach C: Algolia (domain-restricted, skipping)');
  console.log('    YC Algolia key restrictIndices=%2B_production blocks external access.');
  console.log('    Skipping — Inertia page props (Approach A/B) is the correct path.');
  return [];
}

// ── Write outputs ─────────────────────────────────────────────────────────────

function writeOutputs(jobs) {
  if (jobs.length === 0) return;

  const pipelineLines = jobs.map(j =>
    `- [ ] ${j.url}  <!-- ${j.company || 'Unknown'} — ${j.title} | ${j.location} | ${SOURCE} -->`
  );
  const existing = fs.existsSync(PIPELINE_PATH) ? fs.readFileSync(PIPELINE_PATH, 'utf8') : '';
  fs.writeFileSync(PIPELINE_PATH, existing.trimEnd() + '\n' + pipelineLines.join('\n') + '\n');

  const header = !fs.existsSync(HISTORY_PATH) ? 'url\ttitle\tcompany\tlocation\tpostedDate\tsource\tscannedAt\n' : '';
  const historyLines = jobs.map(j =>
    `${j.url}\t${j.title}\t${j.company || ''}\t${j.location}\t${j.postedDate || ''}\t${SOURCE}\t${new Date().toISOString()}`
  ).join('\n');
  appendScanHistory(HISTORY_PATH, header + historyLines + '\n');
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\nYC Work at a Startup Scanner');
  console.log('─'.repeat(60));

  const globalSeen = loadSeen();
  let allJobs = [];

  // Try A, then B, then C — use whichever returns data
  let jobs = await approachA();

  if (jobs.length < 3) {
    console.log('  Approach A returned few results, trying B...');
    const bJobs = await approachB();
    jobs = [...jobs, ...bJobs];
  }

  if (jobs.length < 3) {
    console.log('  Trying Algolia (Approach C)...');
    const cJobs = await approachC();
    jobs = [...jobs, ...cJobs];
  }

  // Filter and dedup
  for (const job of jobs) {
    if (!job.title || !job.url) continue;
    if (!passesFilter(job.title, job.company)) continue;
    const normalized = job.url.split('?')[0];
    if (globalSeen.has(normalized)) continue;
    globalSeen.add(normalized);
    allJobs.push({ ...job, url: normalized });
  }

  allJobs = dedupeByCompanyTitle(allJobs);

  console.log(`\n${'─'.repeat(60)}`);
  console.log(`Total new matches: ${allJobs.length}`);

  if (allJobs.length === 0) {
    console.log('No new roles found.');
    return;
  }

  writeOutputs(allJobs);

  console.log('\nNew roles added to pipeline.md:\n');
  console.log('Company'.padEnd(30) + 'Title'.padEnd(45) + 'Location');
  console.log('─'.repeat(95));
  for (const j of allJobs) {
    console.log((j.company || 'Unknown').padEnd(30) + j.title.padEnd(45) + j.location);
  }

  console.log(`\n${allJobs.length} roles added to data/pipeline.md`);
  console.log('Run: node check-liveness.mjs to verify liveness before evaluation.');
}

main().catch(error => {recordSourceFailure(RUNTIME,'scanner',error);throw error;}).catch(console.error);
