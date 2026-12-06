import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * HN "Who is Hiring" Scanner — parses the most recent Ask HN monthly thread
 * using the Algolia HN search API.
 *
 * Usage: node hn-hiring-scan.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;

// ── Config ────────────────────────────────────────────────────────────────────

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
    'staff', 'head of',
  ],
  // Hard skips — even if title matches, skip these comments
  hardSkip: [
    'clearance required', 'citizenship required', 'ts/sci', 'top secret',
    'secret clearance', 'active clearance',
  ],
});

const SOURCE = 'hn-who-is-hiring';
const BASE_DIR = __dirname;
const PIPELINE_PATH = path.join(BASE_DIR, 'data/pipeline.md');
const HISTORY_PATH  = path.join(BASE_DIR, 'data/scan-history.tsv');
const APPS_PATH     = path.join(BASE_DIR, 'data/applications.md');

// ── Dedup ─────────────────────────────────────────────────────────────────────

function loadSeen() {
  const seen = new Set();

  if (fs.existsSync(HISTORY_PATH)) {
    for (const line of fs.readFileSync(HISTORY_PATH, 'utf8').split('\n').slice(1)) {
      const url = line.split('\t')[0]?.trim();
      if (url) seen.add(url);
    }
  }
  if (fs.existsSync(PIPELINE_PATH)) {
    for (const line of fs.readFileSync(PIPELINE_PATH, 'utf8').split('\n')) {
      const m = line.match(/https?:\/\/[^\s|<]+/);
      if (m) seen.add(m[0].trim());
    }
  }
  if (fs.existsSync(APPS_PATH)) {
    for (const line of fs.readFileSync(APPS_PATH, 'utf8').split('\n')) {
      const m = line.match(/https?:\/\/[^\s|<]+/);
      if (m) seen.add(m[0].trim());
    }
  }

  return seen;
}

// ── Filters ────────────────────────────────────────────────────────────────────

function passesFilter(text) {
  if (RUNTIME.source) return sourceMatches(RUNTIME, text);
  const t = text.toLowerCase();
  const hasPositive = TITLE_FILTER.positive.some(k => t.includes(k));
  const hasNegative = TITLE_FILTER.negative.some(k => t.includes(k));
  return hasPositive && !hasNegative;
}

function hasHardSkip(text) {
  const t = text.toLowerCase();
  return TITLE_FILTER.hardSkip.some(k => t.includes(k));
}

// ── HTML Parsing ──────────────────────────────────────────────────────────────

function stripHtml(html) {
  return html
    .replace(/<p>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')   // forward slash — very common in HN posts
    .replace(/&#x2f;/g, '/')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)));
}

function extractUrls(html) {
  const urls = [];
  // href links
  const hrefRe = /href="(https?:\/\/[^"]+)"/g;
  let m;
  while ((m = hrefRe.exec(html)) !== null) {
    urls.push(m[1]);
  }
  // Bare URLs in plain text
  const bare = stripHtml(html);
  const bareRe = /https?:\/\/[^\s<>"',)]+/g;
  while ((m = bareRe.exec(bare)) !== null) {
    if (!urls.includes(m[0])) urls.push(m[0]);
  }
  return urls;
}

function getApplyUrl(html) {
  const urls = extractUrls(html);
  // Skip HN links and common non-job URLs
  const skip = ['news.ycombinator.com', 'hn.algolia.com', 'twitter.com', 'x.com', 'linkedin.com/in/'];
  const candidate = urls.find(u => !skip.some(s => u.includes(s)));
  return candidate || null;
}

/**
 * Parse a raw HN comment (HTML) to extract:
 *   company, title, location
 *
 * HN "Who is Hiring" comments typically start with:
 *   Company | Title | Location | Remote/Onsite | ...
 * or sometimes: Company (City) | Title | ...
 */
function parseComment(html) {
  const text = stripHtml(html);
  const firstLine = text.split('\n').map(l => l.trim()).find(l => l.length > 5) || '';

  // HN "Who is Hiring" posts use either | or / as delimiters on the first line.
  // Format: Company | Title | Location | Remote/Onsite | ...
  // Some posts use: Company | City | REMOTE | Title | ...
  // Split on | first, fall back to / if fewer than 2 parts
  let parts = firstLine.split(/\s*\|\s*/);
  if (parts.length < 2) {
    parts = firstLine.split(/\s*\/\s*/);
  }

  const company = parts[0]?.trim() || 'Unknown';
  // Second segment is usually the title; if it looks like a city/location, it might be location before title
  let title   = parts[1]?.trim() || '';
  let loc     = parts[2]?.trim() || '';

  // If the "title" slot is all-caps (e.g. "REMOTE", "ONSITE") and part[2] looks like a title, swap
  if (title && title === title.toUpperCase() && title.length < 20 && loc && loc.length > 5) {
    [title, loc] = [loc, title];
  }

  // Detect location indicators in the whole text
  const textLower = text.toLowerCase();
  let location = loc || '';
  if (!location) {
    if (textLower.includes('remote')) location = 'Remote';
    else if (textLower.includes('united states') || textLower.includes(' usa ') || textLower.includes('u.s.')) location = 'USA';
    else location = 'Unknown';
  }

  return { company, title, location, text };
}

// ── Fetch HN Thread ────────────────────────────────────────────────────────────

async function findLatestHiringThread() {
  // Use search_by_date so we get the most recent threads first
  const url = 'https://hn.algolia.com/api/v1/search_by_date?query=Ask+HN+Who+is+Hiring&tags=story,ask_hn&hitsPerPage=10';
  console.log('  Finding latest "Who is Hiring" thread...');
  const res = await fetch(url, { headers: { 'User-Agent': 'career-ops-scanner/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const hits = data.hits || [];

  // Find the "Ask HN: Who is Hiring? (Month Year)" thread (not "wants to be hired", not "who should I talk to")
  const thread = hits.find(h =>
    h.title &&
    h.title.match(/Ask HN: Who is hiring\?/i) &&
    !h.title.toLowerCase().includes('want') &&
    !h.title.toLowerCase().includes('should i')
  );

  if (!thread) throw new Error('Could not find Who is Hiring thread in top 10 results');
  console.log(`  Found thread: "${thread.title}" (id=${thread.objectID}, date=${thread.created_at?.slice(0,10)})`);
  return thread.objectID;
}

async function fetchAllComments(storyId) {
  const allComments = [];
  let page = 0;
  const pageSize = 1000;

  while (true) {
    const url = `https://hn.algolia.com/api/v1/search?tags=comment,story_${storyId}&hitsPerPage=${pageSize}&page=${page}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'career-ops-scanner/1.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching comments page ${page}`);
    const data = await res.json();
    const hits = data.hits || [];
    allComments.push(...hits);
    console.log(`  Fetched page ${page}: ${hits.length} comments (total so far: ${allComments.length})`);
    if (hits.length < pageSize) break;
    page++;
  }

  return allComments;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log(`HN Who is Hiring Scanner — ${today}`);
  console.log('━'.repeat(50));

  const seen = loadSeen();
  const seenCompanyTitle = new Set();

  let storyId;
  try {
    storyId = await findLatestHiringThread();
  } catch (err) {
    console.error(`Fatal: ${err.message}`);
    process.exit(1);
  }

  const comments = await fetchAllComments(storyId);
  console.log(`\nTotal comments to scan: ${comments.length}`);

  const allNew     = [];
  const historyRows = [];
  let dupCount   = 0;
  let titleSkip  = 0;
  let hardSkipped = 0;

  for (const comment of comments) {
    const html = comment.comment_text || '';
    if (!html.trim()) continue;

    const { company, title, location, text } = parseComment(html);

    // Hard skip: clearance, citizenship, TS/SCI
    if (hasHardSkip(text)) {
      hardSkipped++;
      continue;
    }

    // Title filter — check title field AND first 150 chars of full text
    // This prevents matching multi-role posts that mention security deep in the body
    const firstLineText = text.split('\n')[0] || '';
    const checkText = (title + ' ' + firstLineText).slice(0, 300);
    if (!passesFilter(checkText)) {
      titleSkip++;
      continue;
    }

    // Require a non-trivial title (not a URL, not empty)
    const cleanTitle = title.replace(/https?:\/\/\S+/g, '').trim();
    if (cleanTitle.length < 4) {
      titleSkip++;
      continue;
    }

    // Extract apply URL
    const applyUrl = getApplyUrl(html);
    const finalTitle = cleanTitle || 'Security Role';
    const recordUrl = applyUrl || `https://news.ycombinator.com/item?id=${comment.objectID}`;

    // Dedup by URL
    if (seen.has(recordUrl)) { dupCount++; continue; }

    // Dedup by company+title within this run
    const ctKey = `${company.toLowerCase()}|${finalTitle.toLowerCase()}`;
    if (seenCompanyTitle.has(ctKey)) { dupCount++; continue; }

    seen.add(recordUrl);
    seenCompanyTitle.add(ctKey);
    allNew.push({ url: recordUrl, title: finalTitle, company, location });
    historyRows.push([recordUrl, finalTitle, company, location, today, SOURCE, scannedAt].join('\t'));
  }

  // ── Summary ──────────────────────────────────────────────────────────────────

  console.log('\n' + '━'.repeat(50));
  console.log(`HN Scan Complete — ${today}`);
  console.log('━'.repeat(50));
  console.log(`Comments scanned: ${comments.length}`);
  console.log(`New roles:        ${allNew.length}`);
  console.log(`Duplicates:       ${dupCount}`);
  console.log(`Clearance-skipped: ${hardSkipped}`);
  console.log(`Title-skipped:    ${titleSkip}`);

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

  // ── Write pipeline.md ────────────────────────────────────────────────────────

  if (allNew.length > 0) {
    let append = `\n\n# Pipeline — HN Who Is Hiring Scan ${today}\n\n`;
    for (const j of allNew) {
      append += `- [ ] ${j.url}  <!-- ${j.company} — ${j.title} | ${j.location} | HN Who's Hiring -->\n`;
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
