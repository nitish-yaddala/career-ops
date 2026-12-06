import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment, sourceLocationMatches } from './lib/runtime-context.mjs';
/**
 * Job Bank Canada Scanner — fetches from the Government of Canada Job Bank RSS API.
 *
 * Job Bank aggregates listings from all Canadian provinces and territories, including:
 * - Federal postings
 * - Provincial government mirrored listings (SK, AB, MB, NS, NB, NL, etc.)
 * - Private sector postings submitted through the Job Bank system
 *
 * RSS API (no auth required):
 *   https://www.jobbank.gc.ca/jobsearch/feed/jobSearchRSSfeed?term=<keyword>&sort=D&rows=<n>&fprov=<province>
 *
 * Province codes: BC, AB, SK, MB, ON, QC, NB, NS, PE, NL, YT, NT, NU
 *
 * Usage: node jobbank-scan.mjs [--dry-run] [--province BC]
 * --dry-run still reads the public feed; it only suppresses local writes.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;

// ── Config ────────────────────────────────────────────────────────────────────

const PIPELINE_PATH = path.join(__dirname, 'data/pipeline.md');
const HISTORY_PATH  = path.join(__dirname, 'data/scan-history.tsv');
const APPS_PATH     = path.join(__dirname, 'data/applications.md');
const SOURCE        = 'jobbank-ca';

const DRY_RUN = RUNTIME.args.includes('--dry-run');
const provFlag = RUNTIME.args.indexOf('--province');
const SINGLE_PROVINCE = provFlag !== -1 ? RUNTIME.args[provFlag + 1] : null;

// Search terms to run across Job Bank
const SEARCH_TERMS = (RUNTIME.source ? RUNTIME.source.resolved.queries : [
  'security engineer',
  'application security',
  'cybersecurity engineer',
  'penetration tester',
  'cloud security engineer',
  'product security',
  'red team',
  'devsecops',
  'ai security',
  'information security analyst',
]);

// Provinces to scan (focus on tech hubs + all remote-capable provinces)
const PROVINCES = SINGLE_PROVINCE
  ? [SINGLE_PROVINCE]
  : ['BC', 'ON', 'AB', 'QC', 'SK', 'MB', 'NS', 'NB', 'NL', 'PE'];

function provinceForLocation(location) {
  const text=String(location||'').toLowerCase();
  const names={BC:'british columbia',ON:'ontario',AB:'alberta',QC:'quebec',SK:'saskatchewan',MB:'manitoba',NS:'nova scotia',NB:'new brunswick',NL:'newfoundland',PE:'prince edward island',YT:'yukon',NT:'northwest territories',NU:'nunavut'};
  return Object.entries(names).find(([code,name])=>new RegExp('(?:^|[^a-z])'+code.toLowerCase()+'(?:$|[^a-z])').test(text)||text.includes(name))?.[0]||'';
}
const REQUESTS = RUNTIME.source
  ? RUNTIME.source.resolved.searches.map(search=>({term:search.query,province:SINGLE_PROVINCE||provinceForLocation(search.location),location:search.location}))
  : PROVINCES.flatMap(province=>SEARCH_TERMS.map(term=>({term,province})));

// Rows per request (max ~100 per feed call)
const ROWS_PER_REQUEST = 100;

const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'security engineer', 'application security', 'appsec', 'product security',
    'penetration tester', 'pentester', 'red team', 'offensive security',
    'security researcher', 'security consultant', 'cloud security',
    'devsecops', 'detection engineer', 'threat engineer', 'cybersecurity',
    'information security', 'ai security', 'llm security', 'vulnerability',
  ],
  negative: [
    'junior', 'intern', 'embedded', 'firmware', 'physical security',
    'security guard', 'ts/sci', 'top secret', 'active clearance required',
    'ai trainer', 'manager', 'director', 'vp', 'head of', 'vice president',
  ],
});

// ── Dedup ─────────────────────────────────────────────────────────────────────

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
  const hasPositive = TITLE_FILTER.positive.some(k => t.includes(k));
  const hasNegative = TITLE_FILTER.negative.some(k => t.includes(k));
  return hasPositive && !hasNegative;
}

// ── RSS Fetch & Parse ─────────────────────────────────────────────────────────

async function fetchAtom(term, province) {
  const params = new URLSearchParams({
    term: term,
    sort: 'D',
    rows: String(ROWS_PER_REQUEST),
  });
  if (province) params.set('fprov', province);

  const url = `https://www.jobbank.gc.ca/jobsearch/feed/jobSearchRSSfeed?${params}`;

  const res = await fetch(url, {
    headers: {
      // Must use browser-like Accept header — the server returns 406 for application/rss+xml
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept-Language': 'en-CA,en;q=0.9',
    },
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

function parseAtom(xml) {
  // Job Bank returns Atom (not RSS): <entry> elements, not <item>
  const jobs = [];
  const entryPattern = /<entry>([\s\S]*?)<\/entry>/g;
  let match;

  while ((match = entryPattern.exec(xml)) !== null) {
    const block = match[1];

    // Title: <title type="html"><![CDATA[job title]]></title>
    const titleMatch = block.match(/<title[^>]*><!\[CDATA\[([\s\S]*?)\]\]><\/title>/) ||
                       block.match(/<title[^>]*>([\s\S]*?)<\/title>/);

    // URL: <link rel="alternate" type="text/html" href="https://..."/>
    const linkMatch = block.match(/<link[^>]+rel="alternate"[^>]+href="([^"]+)"/);

    // Summary contains employer, location, salary as HTML
    // <summary type="html"><![CDATA[<strong>Job number:</strong> ...<br /><strong>Location:</strong> X<br /><strong>Employer:</strong> Y<br /><strong>Salary:</strong> Z]]></summary>
    const summaryMatch = block.match(/<summary[^>]*><!\[CDATA\[([\s\S]*?)\]\]><\/summary>/);

    // Date: <updated>2026-04-18T16:00:00Z</updated>
    const dateMatch = block.match(/<updated>([\s\S]*?)<\/updated>/);

    const rawTitle   = titleMatch?.[1]?.trim() ?? '';
    const rawUrl     = linkMatch?.[1]?.trim() ?? '';
    const rawSummary = summaryMatch?.[1]?.trim() ?? '';
    const rawDate    = dateMatch?.[1]?.trim() ?? '';

    if (!rawUrl || !rawTitle) continue;

    // Extract employer from summary HTML: <strong>Employer:</strong> Name<br />
    const employerMatch = rawSummary.match(/Employer:<\/strong>\s*([^<]+)/);
    const company = employerMatch?.[1]?.trim() ?? 'Unknown';

    // Extract location from summary HTML: <strong>Location:</strong> City (Province)
    const locationMatch = rawSummary.match(/Location:<\/strong>\s*([^<]+)/);
    const location = locationMatch?.[1]?.trim() ?? 'Canada';

    // Normalize date: "2026-04-18T16:00:00Z" → "2026-04-18"
    const posted = rawDate.slice(0, 10);

    jobs.push({ title: rawTitle, company, location, url: rawUrl, posted });
  }

  return jobs;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log(`Job Bank Canada Scanner — ${today}`);
  console.log(`Provinces: ${[...new Set(REQUESTS.map(request=>request.province||'Canada (national)'))].join(', ')}`);
  console.log(`Search terms: ${SEARCH_TERMS.length}`);
  console.log('━'.repeat(50));

  if (DRY_RUN) console.log('(DRY RUN — no files written)\n');

  const seen = loadSeen();
  const seenThisRun = new Set();
  const allNew = [];
  const historyRows = [];
  let totalFetched = 0;
  let dupCount = 0;
  let titleSkip = 0;
  let errors = 0;

  for (const {province,term,location} of REQUESTS) {
      let xml;
      try {
        xml = await fetchAtom(term, province);
      } catch (err) {
        console.error(`  ERROR [${province}] "${term}": ${err.message}`);
        recordSourceFailure(RUNTIME,'source operation',err);
      errors++;
        continue;
      }

      const jobs = parseAtom(xml);
      totalFetched += jobs.length;

      for (const job of jobs) {
        if(RUNTIME.source&&!province&&!sourceLocationMatches(RUNTIME,job.location,location))continue;
        const url = job.url.trim();
        if (!url || !job.title) continue;

        // Dedup by URL (across all files + this run)
        if (seen.has(url) || seenThisRun.has(url)) {
          dupCount++;
          continue;
        }

        // Title filter
        if (!passesFilter(job.title, job.company)) {
          titleSkip++;
          historyRows.push([url, job.title, job.company, job.location, job.posted, SOURCE + '-title_skip', scannedAt].join('\t'));
          continue;
        }

        seen.add(url);
        seenThisRun.add(url);
        allNew.push({ ...job, url });
        historyRows.push([url, job.title, job.company, job.location, job.posted, SOURCE, scannedAt].join('\t'));
      }
  }

  // ── Summary ───────────────────────────────────────────────────────────────────

  console.log('\n' + '━'.repeat(50));
  console.log(`Job Bank Scan Complete — ${today}`);
  console.log('━'.repeat(50));
  console.log(`Total RSS results:  ${totalFetched}`);
  console.log(`New roles:          ${allNew.length}`);
  console.log(`Duplicates skipped: ${dupCount}`);
  console.log(`Title-filtered:     ${titleSkip}`);
  console.log(`Fetch errors:       ${errors}`);

  if (allNew.length > 0) {
    console.log('\n## New Roles Found\n');
    console.log('Company'.padEnd(30) + 'Title'.padEnd(50) + 'Location'.padEnd(20) + 'URL');
    console.log('-'.repeat(130));
    for (const j of allNew) {
      console.log(
        j.company.padEnd(30).slice(0, 30) +
        j.title.padEnd(50).slice(0, 50) +
        j.location.padEnd(20).slice(0, 20) +
        j.url
      );
    }
  } else {
    console.log('\nNo new roles found.');
  }

  if (DRY_RUN) {
    console.log('\n(DRY RUN — pipeline.md not updated)');
    return;
  }

  // ── Write pipeline.md ─────────────────────────────────────────────────────────

  if (allNew.length > 0) {
    let append = `\n\n# Pipeline — Job Bank Canada Scan ${today}\n\n`;
    for (const j of allNew) {
      append += `- [ ] ${j.url}  <!-- ${j.company} — ${j.title} | ${j.location} | JobBank CA | ${j.posted} -->\n`;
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
