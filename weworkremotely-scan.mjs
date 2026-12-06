#!/usr/bin/env node
import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * WeWorkRemotely Scanner — fetches remote security jobs from WWR RSS feeds.
 *
 * WWR exposes category-level RSS feeds with no auth required.
 * Covers: Programming, DevOps/SysAdmin, and Security categories.
 *
 * Usage: node weworkremotely-scan.mjs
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
const SOURCE        = 'weworkremotely';

const RSS_FEEDS = [
  { url: 'https://weworkremotely.com/categories/remote-programming-jobs.rss',     label: 'Programming' },
  { url: 'https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss', label: 'DevOps/SysAdmin' },
  // Security category RSS returns 301 (broken) — omitted until WWR fixes it
];

const TITLE_FILTER = sourceTitleFilter(RUNTIME, {
  positive: [
    'security engineer', 'application security', 'appsec', 'product security',
    'penetration tester', 'pentester', 'red team', 'offensive security',
    'security researcher', 'security consultant', 'cloud security', 'devsecops',
    'detection engineer', 'threat engineer', 'security architect', 'infosec',
    'vulnerability', 'security analyst', 'cybersecurity', 'network security',
    // DevOps/Programming with security focus
    'security',
  ],
  negative: [
    'junior', 'intern', 'embedded', 'firmware', 'physical security', 'security guard',
    'ts/sci', 'top secret', 'clearance required', 'manager', 'director', 'vp ',
    'vice president', 'principal engineer', 'staff engineer', 'head of',
    'sales', 'marketing', 'account executive', 'customer success',
    'data scientist', 'data analyst', 'product manager', 'designer',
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

function parseRSS(xml) {
  const items = [];
  const itemBlocks = xml.match(/<item>([\s\S]*?)<\/item>/g) || [];
  for (const block of itemBlocks) {
    // Title format: "Company: Job Title"
    const rawTitle = block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/)?.[1]?.trim() || '';
    // WWR title format is "CompanyName: Job Title"
    const colonIdx = rawTitle.indexOf(':');
    const company = colonIdx > 0 ? rawTitle.slice(0, colonIdx).trim() : '';
    const title   = colonIdx > 0 ? rawTitle.slice(colonIdx + 1).trim() : rawTitle;

    // Link — in WWR RSS, the job URL is in <link> after the channel's <link>
    // or in <guid>
    const link = block.match(/<link>(https?:\/\/weworkremotely\.com[^<]+)<\/link>/)?.[1]?.trim() ||
                 block.match(/<guid[^>]*>(https?:\/\/weworkremotely\.com[^<]+)<\/guid>/)?.[1]?.trim() || '';

    const pubDate = block.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1]?.trim() || '';
    const posted = pubDate ? new Date(pubDate).toISOString().slice(0, 10) : '';

    if (title && link) items.push({ title, company, url: link, posted });
  }
  return items;
}

async function fetchFeed({ url, label }) {
  console.log(`  Fetching ${label} ...`);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 career-ops-scanner/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const items = parseRSS(xml);
  console.log(`    → ${items.length} items`);
  return items;
}

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const scannedAt = new Date().toISOString();

  console.log(`WeWorkRemotely Scanner — ${today}`);
  console.log('━'.repeat(50));

  const seen = loadSeen();
  const seenKey = new Set();
  const allNew = [];
  const historyRows = [];
  let dupCount = 0;
  let titleSkip = 0;

  for (const feed of RSS_FEEDS) {
    let items;
    try {
      items = await fetchFeed(feed);
    } catch (err) {
      console.error(`  ERROR ${feed.label}: ${err.message}`);
      continue;
    }

    for (const job of items) {
      const { url, title, company, posted } = job;
      if (!url || !title) continue;

      if (seen.has(url)) { dupCount++; continue; }

      const ctKey = `${company.toLowerCase()}|${title.toLowerCase()}`;
      if (seenKey.has(ctKey)) { dupCount++; continue; }

      if (!passesFilter(title, company)) {
        titleSkip++;
        historyRows.push([url, title, company, 'Remote', posted, SOURCE + '-skipped_title', scannedAt].join('\t'));
        continue;
      }

      seen.add(url);
      seenKey.add(ctKey);
      allNew.push({ url, title, company, posted });
      historyRows.push([url, title, company, 'Remote', posted, SOURCE, scannedAt].join('\t'));
    }
  }

  console.log('\n' + '━'.repeat(50));
  console.log(`WeWorkRemotely Scan Complete — ${today}`);
  console.log(`New roles:     ${allNew.length}`);
  console.log(`Duplicates:    ${dupCount}`);
  console.log(`Title-skipped: ${titleSkip}`);

  if (allNew.length > 0) {
    console.log('\nNew Roles:');
    for (const j of allNew) {
      console.log(`  ${j.company.padEnd(28).slice(0, 28)} ${j.title.slice(0, 50)}`);
    }

    let append = `\n\n# Pipeline — WeWorkRemotely Scan ${today}\n\n`;
    for (const j of allNew) {
      append += `- [ ] ${j.url}  <!-- ${j.company} — ${j.title} | Remote | WeWorkRemotely -->\n`;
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
