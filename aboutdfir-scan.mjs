import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * AboutDFIR Jobs Scanner — scrapes https://aboutdfir.com/jobs/
 * Single WordPress page, server-rendered. All job links are external ATS URLs.
 *
 * Usage:
 *   node aboutdfir-scan.mjs
 *   node aboutdfir-scan.mjs --dry-run
 */

import fs from 'fs';
import { appendScanHistory } from './lib/scan-history.mjs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;

const SOURCE       = 'aboutdfir';
const JOBS_URL     = 'https://aboutdfir.com/jobs/';
const DRY_RUN      = RUNTIME.args.includes('--dry-run');

const PIPELINE_PATH     = path.join(__dirname, 'data/pipeline.md');
const HISTORY_PATH      = path.join(__dirname, 'data/scan-history.tsv');
const APPS_PATH         = path.join(__dirname, 'data/applications.md');
const FINGERPRINTS_PATH = path.join(__dirname, 'data/job-fingerprints.md');

// AboutDFIR is DFIR-focused — broaden positive keywords to catch all IR/forensics titles
const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'incident response', 'dfir', 'digital forensics', 'forensic',
    'threat hunt', 'threat intel', 'malware analyst', 'malware',
    'security analyst', 'security engineer', 'soc analyst', 'soc engineer',
    'detection engineer', 'security operations', 'cyber', 'ctf',
    'penetration tester', 'pentester', 'red team', 'offensive security',
    'application security', 'appsec', 'vulnerability', 'devsecops',
  ],
  negative: [
    'junior', 'intern', 'physical security', 'security guard',
    'ts/sci', 'top secret', 'active clearance', 'salesforce',
    'loss prevention',
  ],
  negative_seniority: [
    'principal ', 'director', 'head of', ' vp ', 'vp of',
  ],
});

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

function passesFilter(title, company = "") {
  if (RUNTIME.source) return sourceMatches(RUNTIME, title, company);
  const t = title.toLowerCase();
  if (!TITLE_FILTER.positive.some(k => t.includes(k))) return false;
  if (TITLE_FILTER.negative.some(k => t.includes(k))) return false;
  if (TITLE_FILTER.negative_seniority.some(k => t.includes(k))) return false;
  return true;
}

function normalizeUrl(url) {
  try { return new URL(url).toString().split('?')[0].replace(/\/$/, ''); }
  catch { return url; }
}

function loadSeen() {
  const seen = new Set();
  for (const fp of [HISTORY_PATH, PIPELINE_PATH, APPS_PATH, FINGERPRINTS_PATH]) {
    if (!fs.existsSync(fp)) continue;
    for (const line of fs.readFileSync(fp, 'utf8').split('\n')) {
      const matches = line.match(/https?:\/\/[^\s|)\]"<,]+/g);
      if (matches) matches.forEach(u => seen.add(normalizeUrl(u)));
    }
  }
  return seen;
}

async function fetchHtml(url) {
  try {
    const res = await fetch(url, { headers: BROWSER_HEADERS });
    if (!res.ok) { console.log(`  HTTP ${res.status}`); return null; }
    return await res.text();
  } catch (err) {
    console.log(`  Fetch error: ${err.message}`);
    return null;
  }
}

function extractJobs(html) {
  const jobs = [];

  // The page has a table/list of jobs. Each row contains:
  //   - Job title (link text or cell text)
  //   - External ATS URL (href pointing to greenhouse/workday/linkedin/etc.)
  // Strategy: find all <a href> pointing to external job-related domains.

  const externalJobDomains = [
    'greenhouse.io', 'lever.co', 'ashbyhq.com', 'workday.com',
    'linkedin.com/jobs', 'indeed.com', 'smartrecruiters.com',
    'bamboohr.com', 'jobvite.com', 'taleo.net', 'icims.com',
    'myworkdayjobs.com', 'breezy.hr', 'recruitee.com', 'apply.',
    'careers.', 'jobs.', 'hiring.',
  ];

  // Find all anchors with href + visible text inside the main content area
  // Look for the jobs section — WordPress uses <article> or <div class="entry-content">
  const contentMatch = html.match(/<(?:article|div[^>]*entry-content[^>]*)>([\s\S]*?)<\/(?:article|div)>/i)
                    ?? [null, html]; // fallback to whole page
  const content = contentMatch[1];

  const linkRe = /<a\s+[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = linkRe.exec(content)) !== null) {
    const href  = m[1];
    const inner = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

    // Skip internal aboutdfir.com links, anchors without meaningful text
    if (href.includes('aboutdfir.com')) continue;
    if (inner.length < 5) continue;

    // Must look like an external job posting
    const isJobLink = externalJobDomains.some(d => href.includes(d))
      || href.match(/\/jobs?\/|\/careers?\/|\/openings?\/|\/apply\//i);
    if (!isJobLink) continue;

    // The link text IS the job title on AboutDFIR
    const title = inner.replace(/&amp;/g, '&').replace(/&#8211;/g, '–').trim();
    const norm  = normalizeUrl(href);

    // Try to extract company name from surrounding context
    const idx    = content.indexOf(m[0]);
    const ctx    = content.slice(Math.max(0, idx - 400), idx + 200);
    const tdMatch = ctx.match(/<td[^>]*>\s*([^<]{2,60})\s*<\/td>/g);
    const company = tdMatch ? tdMatch[tdMatch.length - 1].replace(/<[^>]+>/g, '').trim() : '';

    jobs.push({ title, company, location: 'Unknown', url: norm });
  }

  return jobs;
}

function writeOutputs(jobs) {
  const today = new Date().toISOString().split('T')[0];
  const header  = `\n\n# Pipeline — AboutDFIR Jobs Scan ${today}\n\n`;
  const entries = jobs.map(j =>
    `- [ ] ${j.url}  <!-- ${j.company || 'Unknown'} — ${j.title} | ${j.location} | ${SOURCE} -->`
  ).join('\n');

  const existing = fs.existsSync(PIPELINE_PATH) ? fs.readFileSync(PIPELINE_PATH, 'utf8') : '';
  fs.writeFileSync(PIPELINE_PATH, existing.trimEnd() + header + entries + '\n');

  const histHeader = !fs.existsSync(HISTORY_PATH) ? 'url\ttitle\tcompany\tlocation\tpostedDate\tsource\tscannedAt\n' : '';
  const histRows   = jobs.map(j =>
    `${j.url}\t${j.title}\t${j.company || ''}\t\t\t${SOURCE}\t${new Date().toISOString()}`
  ).join('\n');
  appendScanHistory(HISTORY_PATH, histHeader + histRows + '\n');
}

async function main() {
  console.log('\nAboutDFIR Jobs Scanner');
  console.log('─'.repeat(60));
  if (DRY_RUN) console.log('Mode: dry-run');

  console.log(`  Fetching: ${JOBS_URL}`);
  const html = await fetchHtml(JOBS_URL);
  if (!html) { console.log('✗ Failed to fetch page.'); process.exit(1); }
  console.log(`  Got ${html.length} chars`);

  const rawJobs = extractJobs(html);
  console.log(`  Raw links extracted: ${rawJobs.length}`);

  const seen = loadSeen();
  const newJobs = [];
  const deduped = new Set();

  for (const job of rawJobs) {
    if (!job.title || !job.url) continue;
    if (deduped.has(job.url)) continue;
    deduped.add(job.url);
    if (!passesFilter(job.title, job.company)) continue;
    if (seen.has(job.url)) continue;
    newJobs.push(job);
  }

  console.log(`  After filter+dedup: ${newJobs.length} new roles`);
  console.log('─'.repeat(60));

  if (newJobs.length === 0) { console.log('No new roles found.'); return; }

  console.log('\n' + 'Title'.padEnd(60) + 'URL');
  console.log('─'.repeat(110));
  for (const j of newJobs) {
    console.log(j.title.slice(0, 59).padEnd(60) + j.url.slice(0, 80));
  }

  if (!DRY_RUN) {
    writeOutputs(newJobs);
    console.log(`\n✓ ${newJobs.length} roles written to data/pipeline.md`);
  } else {
    console.log('\n[dry-run] pipeline.md not modified.');
  }
}

main().catch(error => {recordSourceFailure(RUNTIME,'scanner',error);throw error;}).catch(console.error);
