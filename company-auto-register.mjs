#!/usr/bin/env node
import { runtimeContext, rejectUnsupportedProfile } from './lib/runtime-context.mjs';
rejectUnsupportedProfile(runtimeContext(import.meta.url), 'company-auto-register');
/**
 * Company Auto-Register — two-phase company discovery.
 *
 * Phase 1 (URL-based): extracts Greenhouse/Ashby/Lever slugs directly from
 *   ATS URLs in pipeline.md, job-fingerprints.md, and applications.md.
 *   Works for any aggregator that links directly to the company ATS board.
 *
 * Phase 2 (LinkedIn name resolution): extracts company names from LinkedIn
 *   job card comments in pipeline.md, generates slug candidates, and probes
 *   GH/Ashby/Lever APIs to discover their ATS. This catches companies whose
 *   only pipeline entry is a linkedin.com/jobs/view/... URL.
 *
 * Usage:
 *   node company-auto-register.mjs           # apply changes
 *   node company-auto-register.mjs --dry-run # preview only
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { atomicJson } from './lib/workspace-state.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PIPELINE_PATH    = path.join(__dirname, 'data/pipeline.md');
const FINGERPRINT_PATH = path.join(__dirname, 'data/job-fingerprints.md');
const APPS_PATH        = path.join(__dirname, 'data/applications.md');
const INVENTORY_PATH   = path.join(__dirname, 'config/legacy-company-inventory.json');

const DRY_RUN = process.argv.includes('--dry-run');

const PROBE_TIMEOUT_MS = 6000;
const PROBE_BATCH_SIZE = 10; // parallel probes per batch

// ── Phase 1: ATS URL detection ────────────────────────────────────────────────

const ATS_PATTERNS = [
  {
    ats: 'greenhouse',
    regex: /https?:\/\/(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/([a-z0-9_-]+)/i,
  },
  {
    ats: 'ashby',
    regex: /https?:\/\/jobs\.ashbyhq\.com\/([a-z0-9_-]+)/i,
  },
  {
    ats: 'lever',
    regex: /https?:\/\/jobs\.lever\.co\/([a-z0-9_-]+)/i,
  },
];

const JUNK_SLUGS = new Set([
  'jobs', 'apply', 'view', 'api', 'v1', 'v2', 'posting', 'postings',
  'embed', 'widget', 'careers', 'job', 'application', 'gh',
]);

function isJunkSlug(slug) {
  if (JUNK_SLUGS.has(slug)) return true;
  if (slug.length < 2) return true;
  if (/^[0-9a-f]{8,}$/i.test(slug)) return true;
  if (/%[0-9a-f]{2}/i.test(slug)) return true;
  if (/^\d+$/.test(slug)) return true;
  return false;
}

function detectATS(url) {
  for (const { ats, regex } of ATS_PATTERNS) {
    const m = url.match(regex);
    if (!m) continue;
    const raw = m[1].split('/')[0].toLowerCase();
    if (isJunkSlug(raw)) continue;
    return { ats, slug: raw };
  }
  return null;
}

function extractURLs(text) {
  const urls = [];
  const re = /https?:\/\/[^\s|<\t\)'"]+/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    urls.push(m[0].trim().replace(/[.,;]+$/, ''));
  }
  return urls;
}

// ── Phase 2: LinkedIn name resolution ────────────────────────────────────────

// Noise words to strip when generating slug candidates from a company name
const SLUG_NOISE = /\b(inc|llc|ltd|corp|co|group|technologies|technology|tech|solutions|networks|network|systems|system|security|services|service|global|international|software|cloud|cyber|digital|labs|lab|ai)\b\.?/gi;

function generateSlugs(companyName) {
  const base = companyName
    .toLowerCase()
    .replace(/[&+]/g, 'and')
    .replace(SLUG_NOISE, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  const full = companyName
    .toLowerCase()
    .replace(/[&+]/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  const candidates = [
    full.replace(/\s+/g, ''),        // "paloaltonetworks"
    full.replace(/\s+/g, '-'),        // "palo-alto-networks"
    base.replace(/\s+/g, ''),        // "paloalto" (noise stripped)
    base.replace(/\s+/g, '-'),        // "palo-alto"
  ].filter(s => s.length >= 2);

  return [...new Set(candidates)];
}

// NON-ATS URL patterns — boards whose URLs don't embed an ATS slug.
// For entries from these sources, company name must be extracted from the
// comment or pipe metadata rather than the URL itself.
const NON_ATS_URL_PATTERNS = [
  /linkedin\.com\/jobs\/view\//,
  /remoteok\.io\/jobs\//,
  /weworkremotely\.com\//,
  /jobicy\.com\//,
  /builtin\.com\//,
  /dice\.com\//,
  /hiringcafe\.com\//,
  /isecjobs\.com\//,
  /jobbank\.gc\.ca\//,
  /gojobs\.gov\.on\.ca\//,
  /about\.dfir\.science\//,
  /allegisinc\.com\//,
  /alberta\.ca\//,
];

function isNonATSUrl(url) {
  // Also treat any URL that Phase 1 can't detect as non-ATS
  return NON_ATS_URL_PATTERNS.some(re => re.test(url)) || !detectATS(url);
}

// Extract company names from ALL non-ATS pipeline entries.
// Handles two formats:
//   <!-- Company — Title | Location | Source --> (LinkedIn, HiringCafe, isecjobs)
//   | Company | Title  (pipe-delimited pipeline format)
function extractCompanyNamesFromPipeline(pipelineText) {
  const companies = new Set();

  for (const line of pipelineText.split('\n')) {
    // Only process pending/processed pipeline entries
    if (!/^\s*- \[/.test(line)) continue;

    // Extract the URL from the line
    const urlMatch = line.match(/https?:\/\/[^\s|<\t\)'"]+/);
    if (!urlMatch) continue;
    const url = urlMatch[0].trim().replace(/[.,;]+$/, '');

    // Skip if Phase 1 already handles this URL (direct ATS link)
    if (detectATS(url)) continue;

    // Format 1: <!-- Company — Title | ... --> comment
    const commentMatch = line.match(/<!--\s*([^—–\-\n]{2,80?})\s*[—–\-]/);
    if (commentMatch) {
      const raw = commentMatch[1].trim();
      if (raw.length >= 2 && raw.length <= 80 && !/^https?:/.test(raw) && !/^\d/.test(raw)) {
        companies.add(raw);
        continue;
      }
    }

    // Format 2: | Company | Title  (pipe-delimited)
    // e.g.: - [ ] https://... | Acme Corp | Senior Security Engineer
    const pipeMatch = line.match(/https?:\/\/[^\s|]+\s*\|\s*([^|]+?)\s*\|/);
    if (pipeMatch) {
      const raw = pipeMatch[1].trim();
      if (raw.length >= 2 && raw.length <= 80 && !/^https?:/.test(raw) && !/^\d/.test(raw)) {
        companies.add(raw);
      }
    }
  }

  return [...companies];
}

// ── ATS probing ───────────────────────────────────────────────────────────────

const UA_HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' };

async function probeGreenhouse(slug) {
  try {
    const r = await fetch(
      `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`,
      { headers: UA_HEADERS, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) }
    );
    return r.ok ? 'greenhouse' : null;
  } catch { return null; }
}

async function probeAshby(slug) {
  try {
    const r = await fetch('https://jobs.ashbyhq.com/api/non-user-graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0',
        'Referer': `https://jobs.ashbyhq.com/${slug}`,
      },
      body: JSON.stringify({
        operationName: 'ApiJobBoardWithTeams',
        variables: { organizationHostedJobsPageName: slug },
        query: 'query ApiJobBoardWithTeams($organizationHostedJobsPageName:String!){jobBoard:jobBoardWithTeams(organizationHostedJobsPageName:$organizationHostedJobsPageName){jobPostings{id}}}',
      }),
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (!r.ok) return null;
    const d = await r.json();
    // null jobBoard means slug doesn't exist on Ashby
    return d?.data?.jobBoard != null ? 'ashby' : null;
  } catch { return null; }
}

async function probeLever(slug) {
  try {
    const r = await fetch(
      `https://api.lever.co/v0/postings/${slug}?mode=json`,
      { headers: UA_HEADERS, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) }
    );
    // Lever returns 200 + empty array for valid-but-empty boards; non-existent = 404
    return r.ok ? 'lever' : null;
  } catch { return null; }
}

// Returns {ats, slug} for the first match, or null if none found
async function probeCompany(companyName) {
  const slugCandidates = generateSlugs(companyName);
  for (const slug of slugCandidates) {
    if (isJunkSlug(slug)) continue;
    const [gh, ashby, lever] = await Promise.all([
      probeGreenhouse(slug),
      probeAshby(slug),
      probeLever(slug),
    ]);
    const ats = gh ?? ashby ?? lever;
    if (ats) return { ats, slug, label: companyName };
  }
  return null;
}

// ── Shared helpers ────────────────────────────────────────────────────────────

function readLegacyInventory() {
  if(!fs.existsSync(INVENTORY_PATH))return [];
  const records=JSON.parse(fs.readFileSync(INVENTORY_PATH,'utf8'));
  if(!Array.isArray(records)||records.some(record=>!record||typeof record.label!=='string'||typeof record.ats!=='string'))throw new Error('Legacy company inventory must be a validated array of company records.');
  return records;
}
function loadExistingSlugs() {
  return new Set(readLegacyInventory().filter(record=>record.slug).map(record=>`${record.ats}:${record.slug}`));
}

function labelFromSlug(slug) {
  return slug.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function writeToInventory(companies, today) {
  const sorted=[...companies.values()].sort((a,b)=>a.ats.localeCompare(b.ats)||a.slug.localeCompare(b.slug));
  const additions=sorted.map(company=>({label:company.label||labelFromSlug(company.slug),ats:company.ats,slug:company.slug,notes:`${company.source||'auto-discovered'} ${today}`}));
  atomicJson(__dirname,'config/legacy-company-inventory.json',[...readLegacyInventory(),...additions]);
  console.log(`Company Auto-Register: appended ${additions.length} companies to the private legacy inventory.`);
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const existingSlugs = loadExistingSlugs();
  const newCompanies = new Map(); // "ats:slug" → {ats, slug, label, source}

  // ── Phase 1: URL-based detection ─────────────────────────────────────────
  const sources = [PIPELINE_PATH, FINGERPRINT_PATH, APPS_PATH];
  let allURLs = [];
  for (const src of sources) {
    if (!fs.existsSync(src)) continue;
    allURLs = allURLs.concat(extractURLs(fs.readFileSync(src, 'utf-8')));
  }

  for (const url of allURLs) {
    const detected = detectATS(url);
    if (!detected) continue;
    const key = `${detected.ats}:${detected.slug}`;
    if (existingSlugs.has(key) || newCompanies.has(key)) continue;
    newCompanies.set(key, { ...detected, label: labelFromSlug(detected.slug), source: 'url-detected' });
  }

  console.log(`Company Auto-Register Phase 1 (URL): ${newCompanies.size} new companies from ATS URLs`);

  // ── Phase 2: LinkedIn name resolution ─────────────────────────────────────
  const pipelineText = fs.existsSync(PIPELINE_PATH)
    ? fs.readFileSync(PIPELINE_PATH, 'utf-8')
    : '';

  const linkedInNames = extractCompanyNamesFromPipeline(pipelineText);

  // Filter to only names not already covered by a slug in the scanner
  // (slug-level check — we probe to find the actual slug, so pre-filter by label similarity)
  const existingLabels = new Set(readLegacyInventory().map(company=>company.label.toLowerCase().replace(/[^a-z0-9]/g,'')));

  const toProbe = linkedInNames.filter(name => {
    const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    return !existingLabels.has(normalized);
  });

  if (toProbe.length > 0) {
    console.log(`Company Auto-Register Phase 2 (name probe): probing ${toProbe.length} companies from non-ATS boards...`);
    let resolved = 0;

    // Process in batches to avoid overwhelming the APIs
    for (let i = 0; i < toProbe.length; i += PROBE_BATCH_SIZE) {
      const batch = toProbe.slice(i, i + PROBE_BATCH_SIZE);
      const results = await Promise.all(batch.map(name => probeCompany(name)));

      for (let j = 0; j < batch.length; j++) {
        const result = results[j];
        if (!result) continue;
        const key = `${result.ats}:${result.slug}`;
        if (existingSlugs.has(key) || newCompanies.has(key)) continue;
        newCompanies.set(key, { ...result, source: 'linkedin-resolved' });
        resolved++;
        console.log(`  ✓ [${result.ats.padEnd(10)}] ${result.label} → slug: ${result.slug}`);
      }
    }

    console.log(`Company Auto-Register Phase 2: resolved ${resolved}/${toProbe.length} companies via ATS probe`);
    if (toProbe.length - resolved > 0) {
      console.log(`  (${toProbe.length - resolved} not found on GH/Ashby/Lever — Workday/custom ATS or not hiring)`);
    }
  } else {
    console.log('Company Auto-Register Phase 2: no unknown companies to probe');
  }

  // ── Write ──────────────────────────────────────────────────────────────────
  if (newCompanies.size === 0) {
    console.log('Company Auto-Register: nothing new to write.');
    return;
  }

  console.log(`\nCompany Auto-Register: ${newCompanies.size} total new companies detected:`);
  for (const [, c] of newCompanies) {
    console.log(`  [${c.ats.padEnd(10)}] ${c.label} (${c.slug}) [${c.source}]`);
  }

  if (DRY_RUN) {
    console.log('\nDRY RUN — no changes written.');
    return;
  }

  writeToInventory(newCompanies, today);
}

main().catch(err => { console.error('Fatal:', err); process.exit(1); });
