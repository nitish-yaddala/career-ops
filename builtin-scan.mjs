import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * BuiltIn Job Scanner — city-based tech jobs board.
 *
 * Approach A: Public remote cybersecurity/security pages (HTML parse)
 * Approach B: BuiltIn JSON API or Algolia (from page source)
 * Approach C: RSS feed
 *
 * Usage: node builtin-scan.mjs
 */

import fs from 'fs';
import { appendScanHistory } from './lib/scan-history.mjs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;

// ── Config ────────────────────────────────────────────────────────────────────

const SOURCE = 'builtin';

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

// BuiltIn public URL paths to scan
const SCAN_PATHS = [
  '/jobs/remote/cybersecurity',
  '/jobs/remote/dev-engineering/security',
  '/jobs/remote/cybersecurity?page=2',
  '/jobs/remote/dev-engineering/security?page=2',
];

// City-specific cybersecurity pages (broader coverage beyond remote-only)
const CITY_PATHS = [
  '/jobs/chicago/cybersecurity',
  '/jobs/new-york/cybersecurity',
  '/jobs/austin/cybersecurity',
  '/jobs/seattle/cybersecurity',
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
      headers: {
        'User-Agent': UA,
        'Accept-Language': 'en-US,en;q=0.9',
        Accept: 'text/html,application/xhtml+xml',
        ...headers,
      },
    });
    if (!res.ok) {
      console.log(`    HTTP ${res.status} for ${url}`);
      return null;
    }
    return await res.text();
  } catch (err) {
    console.log(`    Fetch error for ${url}: ${err.message}`);
    return null;
  }
}

async function fetchJson(url, opts = {}) {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': UA,
        'Accept-Language': 'en-US,en;q=0.9',
        Accept: 'application/json',
        ...opts.headers,
      },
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

// ── Approach A: HTML parse of BuiltIn remote pages ───────────────────────────
//
// BuiltIn page structure (verified 2026-04-14):
//   Company: <a data-builtin-track-job-id="ID" class="card-alias-after-overlay ..."><span>COMPANY</span></a>
//   Title:   <h2 ...><a href="/job/SLUG" data-builtin-track-job-id="ID" ...>TITLE</a></h2>
//
// There is NO __NEXT_DATA__ — it's server-rendered Django/Rails HTML.

function parseBuiltinHtml(html) {
  if (!html) return [];
  const jobs = [];

  // Primary parser: match h2 title links, then look backwards for the company span
  // The company <a> with data-builtin-track-job-id comes BEFORE the <h2> in each card.
  const h2Regex = /<h2[^>]*><a[^>]+href="(\/job\/[^"?]+)"[^>]+data-builtin-track-job-id="(\d+)"[^>]*>([^<]+)<\/a><\/h2>/g;
  let m;

  while ((m = h2Regex.exec(html)) !== null) {
    const jobPath = m[1];
    const jobId = m[2];
    const title = m[3].trim().replace(/&#x[0-9a-f]+;/gi, s => String.fromCodePoint(parseInt(s.slice(3, -1), 16)));
    const url = `https://builtin.com${jobPath}`;

    // Look backwards up to 500 chars for the matching company span
    const before = html.slice(Math.max(0, m.index - 500), m.index);
    const compMatch = before.match(/data-builtin-track-job-id="\d+"[^>]*>[^<]*<span>([^<]+)<\/span>/);
    const company = compMatch ? compMatch[1].trim() : '';

    jobs.push({ title, company, location: 'Remote', url: url.split('?')[0], postedDate: '' });
  }

  return jobs;
}

async function approachA() {
  console.log('  Approach A: HTML parse of remote/category pages');
  const results = [];

  // Combine remote-specific category pages + national cybersecurity pages
  const allPaths = RUNTIME.source ? RUNTIME.source.resolved.searches.map(s=>`/jobs?search=${encodeURIComponent(s.query)}&location=${encodeURIComponent(s.location)}`) : [...SCAN_PATHS, ...CITY_PATHS];

  for (const pagePath of allPaths) {
    const url = `https://builtin.com${pagePath}`;
    console.log(`    Fetching: ${url}`);
    const html = await fetchText(url, { Referer: 'https://builtin.com/jobs/remote' });
    if (html) {
      const jobs = parseBuiltinHtml(html);
      console.log(`    -> ${jobs.length} jobs parsed`);
      results.push(...jobs);
    }
    await sleep(1200 + Math.random() * 600);
  }

  return results;
}

// ── Approach B: BuiltIn JSON API / Algolia ────────────────────────────────────

async function extractAlgoliaFromBuiltin() {
  const html = await fetchText('https://builtin.com/jobs/remote/cybersecurity');
  if (!html) return null;

  // Look for Algolia credentials
  const appIdMatch = html.match(/(?:ALGOLIA_APP_ID|algoliaAppId|appId)['":\s]+['"]([A-Z0-9]{8,12})['"]/i);
  const apiKeyMatch = html.match(/(?:ALGOLIA_SEARCH_KEY|searchOnlyKey|apiKey)['":\s]+['"]([a-f0-9]{20,40})['"]/i);

  return (appIdMatch && apiKeyMatch) ? { appId: appIdMatch[1], apiKey: apiKeyMatch[1] } : null;
}

async function approachB() {
  console.log('  Approach B: BuiltIn API / Algolia');
  const results = [];

  // Try direct API first
  const apiEndpoints = RUNTIME.source ? RUNTIME.source.resolved.searches.map(s=>`https://builtin.com/api/jobs?search=${encodeURIComponent(s.query)}&location=${encodeURIComponent(s.location)}`) : [
    'https://builtin.com/api/jobs?category=cybersecurity&remote=true&page=1',
    'https://builtin.com/api/v2/jobs?category=security&remote=true',
  ];

  for (const endpoint of apiEndpoints) {
    const data = await fetchJson(endpoint, {
      headers: { Referer: 'https://builtin.com/jobs/remote/cybersecurity' },
    });
    if (data && (Array.isArray(data.jobs) || Array.isArray(data))) {
      const jobs = Array.isArray(data) ? data : (data.jobs ?? []);
      console.log(`    API ${endpoint} -> ${jobs.length} results`);
      for (const j of jobs) {
        const title = j.title ?? '';
        const company = j.company?.name ?? j.companyName ?? '';
        const location = j.remote ? 'Remote' : (j.city ?? 'USA');
        const url = j.url ?? j.jobUrl ?? (j.slug ? `https://builtin.com/job/remote/${j.slug}` : '');
        if (title && url) results.push({ title, company, location, url: url.split('?')[0], postedDate: j.postedDate ?? '' });
      }
      if (results.length > 0) break;
    }
    await sleep(500);
  }

  // Try Algolia if API returned nothing
  if (results.length === 0) {
    const creds = await extractAlgoliaFromBuiltin();
    if (creds) {
      console.log(`    Trying Algolia appId=${creds.appId}`);
      for (const q of (RUNTIME.source ? RUNTIME.source.resolved.queries : ['security engineer', 'application security', 'cloud security'])) {
        const data = await fetchJson(
          `https://${creds.appId}-dsn.algolia.net/1/indexes/*/queries`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Algolia-Application-Id': creds.appId,
              'X-Algolia-API-Key': creds.apiKey,
            },
            body: JSON.stringify({
              requests: [{ indexName: 'jobs', query: q, params: 'hitsPerPage=50' }],
            }),
          }
        );
        const hits = data?.results?.[0]?.hits ?? [];
        console.log(`    Algolia "${q}" -> ${hits.length} hits`);
        for (const h of hits) {
          const title = h.title ?? '';
          const company = h.company?.name ?? h.companyName ?? '';
          const location = h.remote ? 'Remote' : (h.city ?? 'USA');
          const url = h.url ?? (h.id ? `https://builtin.com/job/${h.id}` : '');
          if (title && url) results.push({ title, company, location, url: url.split('?')[0], postedDate: '' });
        }
        await sleep(400);
      }
    } else {
      console.log('    No Algolia credentials found, skipping');
    }
  }

  return results;
}

// ── Approach C: RSS feed ──────────────────────────────────────────────────────

function parseRssXml(xml) {
  const jobs = [];
  if (!xml) return jobs;

  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemRegex.exec(xml)) !== null) {
    const item = m[1];
    const titleMatch = item.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>/) ?? item.match(/<title>([^<]*)<\/title>/);
    const linkMatch = item.match(/<link>([^<]*)<\/link>/);
    const dateMatch = item.match(/<pubDate>([^<]*)<\/pubDate>/);

    const title = titleMatch ? titleMatch[1].trim() : '';
    const url = linkMatch ? linkMatch[1].trim() : '';
    const postedDate = dateMatch ? dateMatch[1].trim() : '';

    // BuiltIn RSS items typically have "Title - Company" in <title>
    const parts = title.split(' - ');
    const jobTitle = parts[0]?.trim() ?? title;
    const company = parts[1]?.trim() ?? '';

    if (jobTitle && url) jobs.push({ title: jobTitle, company, location: 'Remote', url: url.split('?')[0], postedDate });
  }
  return jobs;
}

async function approachC() {
  console.log('  Approach C: RSS feed');
  const rssUrls = [
    'https://builtin.com/jobs/rss?category=cybersecurity',
    'https://builtin.com/jobs/rss?category=cybersecurity&remote=true',
    'https://builtin.com/rss/jobs/cybersecurity',
  ];

  for (const url of rssUrls) {
    const xml = await fetchText(url, { Accept: 'application/rss+xml,text/xml,application/xml' });
    if (xml && xml.includes('<item>')) {
      const jobs = parseRssXml(xml);
      console.log(`    RSS ${url} -> ${jobs.length} items`);
      return jobs;
    }
    await sleep(500);
  }

  console.log('    No valid RSS feed found');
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
  console.log('\nBuiltIn Job Scanner');
  console.log('─'.repeat(60));

  const globalSeen = loadSeen();
  let allJobs = [];

  // Try A first (most reliable — direct HTML from BuiltIn pages)
  let jobs = await approachA();

  // B if A returned little
  if (jobs.length < 5) {
    console.log('  Approach A returned few results, trying B...');
    const bJobs = await approachB();
    jobs = [...jobs, ...bJobs];
  }

  // C as final fallback
  if (jobs.length < 3) {
    console.log('  Trying RSS (Approach C)...');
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
