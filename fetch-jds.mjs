#!/usr/bin/env node
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';
/**
 * fetch-jds.mjs — Zero-token JD prefetcher.
 *
 * Reads all fresh [ ] pipeline entries, hits public APIs / pages directly,
 * and writes clean JD text to jds/{id}.md. Evaluator agents read from jds/ instead
 * of re-downloading the JD themselves — saves token budget on every eval batch.
 *
 * Supported sources (no auth required):
 *   Greenhouse  — boards-api.greenhouse.io JSON API
 *   Ashby       — GraphQL API (non-user endpoint)
 *   Lever       — api.lever.co JSON API
 *   LinkedIn    — jobs-guest HTML endpoint (JSON-LD + description div)
 *   Workday     — page fetch + JSON-LD extraction
 *   SmartRecruiters — api.smartrecruiters.com public postings API
 *   Dice        — page fetch + JSON-LD extraction
 *
 * Remaining (needs browser/auth): Jobvite, Workable, Rippling, custom ATS
 * — handled by the jd-fetcher Claude agent as fallback.
 *
 * Usage:
 *   node fetch-jds.mjs              # fetch all unfetched fresh entries
 *   node fetch-jds.mjs --dry-run    # preview without writing
 *   node fetch-jds.mjs --force      # re-fetch even if jds/ file already exists
 *   node fetch-jds.mjs --url URL    # fetch only this exact public posting
 */

import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const __dirname = RUNTIME.workspaceRoot;
const PIPELINE    = path.join(__dirname, 'data/pipeline.md');
const JDS_DIR     = path.join(__dirname, 'jds');
const DRY_RUN     = RUNTIME.args.includes('--dry-run');
let TARGET_URL = null;
for(let index=0;index<RUNTIME.args.length;index++) {
  const arg=RUNTIME.args[index];
  if(arg==='--url') {
    if(TARGET_URL!==null)throw new Error('--url may be specified only once.');
    const value=RUNTIME.args[++index];
    if(!value||value.startsWith('--'))throw new Error('--url requires an exact public posting URL.');
    let target;try{target=new URL(value);}catch{throw new Error('--url must be a valid HTTP(S) URL.');}
    if(!['http:','https:'].includes(target.protocol)||target.username||target.password)throw new Error('--url must be a public HTTP(S) URL without credentials.');
    TARGET_URL=value;
  } else if(!['--dry-run','--force'].includes(arg))throw new Error(`Unknown fetch-jds argument: ${arg}`);
}
if(TARGET_URL&&!parseEntry(TARGET_URL))throw new Error('Selected --url source has no deterministic JD adapter; needs an agent fetch.');
lockRuntime(RUNTIME, {write: !DRY_RUN});
const FORCE       = RUNTIME.args.includes('--force');
const today       = new Date().toISOString().split('T')[0];

if (!DRY_RUN) fs.mkdirSync(JDS_DIR, { recursive: true });

// ── URL → job ID + ATS type ────────────────────────────────────────────────────

function parseEntry(url) {
  // Greenhouse: job-boards.greenhouse.io/{company}/jobs/{id} or boards.greenhouse.io/{company}/jobs/{id}
  let m = url.match(/greenhouse\.io\/([^/]+)\/jobs\/(\d+)/i);
  if (m) return { ats: 'greenhouse', company: m[1], id: m[2] };

  // Custom-domain Greenhouse: ?gh_jid=12345
  m = url.match(/[?&]gh_jid=(\d+)/i);
  if (m) {
    // Extract company from the hostname slug if present in known registries
    const host = url.match(/https?:\/\/([^/?]+)/)?.[1] || 'unknown';
    return { ats: 'greenhouse-custom', company: host, id: m[1] };
  }

  // Ashby: jobs.ashbyhq.com/{company}/{uuid}
  m = url.match(/ashbyhq\.com\/([^/?]+)\/([0-9a-f-]{36})/i);
  if (m) return { ats: 'ashby', company: m[1], id: m[2] };

  // Lever: jobs.lever.co/{company}/{uuid}  (strip /apply suffix if present)
  m = url.replace(/\/apply\/?$/, '').match(/lever\.co\/([^/?]+)\/([0-9a-f-]{36})/i);
  if (m) return { ats: 'lever', company: m[1], id: m[2] };

  // LinkedIn: linkedin.com/jobs/view/{slug}-{id} or /jobs/view/{id}
  m = url.match(/linkedin\.com\/jobs\/view\/.*?[/-](\d{7,})\/?(?:\?|$)/i) ||
      url.match(/linkedin\.com\/jobs\/view\/.*?[/-](\d{7,})\/?$/i);
  if (m) return { ats: 'linkedin', company: 'linkedin', id: m[1] };

  // Workday: {company}.wd{n}.myworkdayjobs.com/{site}/job/{location}/{title}_{jobId}
  m = url.match(/([^.]+)\.(wd\d+)\.myworkdayjobs\.com\/([^/]+)\/job\/[^/]+\/[^_/]+_([^/?&#]+)/i);
  if (m) return { ats: 'workday', company: m[1], wdInstance: m[2], site: m[3], id: m[4] };

  // SmartRecruiters: jobs.smartrecruiters.com/{company}/{jobId}
  m = url.match(/smartrecruiters\.com\/([^/]+)\/(\d+)/i);
  if (m) return { ats: 'smartrecruiters', company: m[1], id: m[2] };

  // Dice: dice.com/job-detail/{uuid}
  m = url.match(/dice\.com\/job-detail\/([0-9a-f-]+)/i);
  if (m) return { ats: 'dice', company: 'dice', id: m[1] };

  return null;
}

// ── ATS API fetchers ───────────────────────────────────────────────────────────

function decodeDescriptionEntities(value) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return value.replace(/&(#(?:x[0-9a-f]+|\d+)|amp|lt|gt|quot|apos|nbsp);/gi, (entity, name) => {
    if (!name.startsWith('#')) return named[name.toLowerCase()];
    const point = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
      ? String.fromCodePoint(point) : entity;
  });
}

function greenhouseDescriptionText(content) {
  let value = content || '';
  const htmlTag = /<\/?(?:p|div|h[1-6]|ul|ol|li|br|hr|blockquote|section|table|thead|tbody|tr|td|th|span|a|b|strong|i|em|u|code|pre)\b[^>]*>/i;
  const transportedMarkup = /^\s*(?:<(?:br|hr)\b[^>]*>|<([a-z][\w:-]*)\b[^>]*>[\s\S]*<\/\1\s*>)/i;
  // Probe transport layers without consuming entity syntax in ordinary visible text.
  let prospective = value;
  for (let depth = 0; depth < 2 && !htmlTag.test(value); depth++) {
    const decoded = decodeDescriptionEntities(prospective);
    if (decoded === prospective) break;
    prospective = decoded;
    if (htmlTag.test(prospective) && transportedMarkup.test(prospective)) value = prospective;
  }
  if (htmlTag.test(value)) {
    value = value
      .replace(/<(?:br|hr)\b[^>]*>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<\/li\s*>/gi, '')
      .replace(/<\/?(?:p|div|h[1-6]|ul|ol|blockquote|section|table|thead|tbody|tr|td|th|pre)\b[^>]*>/gi, '\n')
      .replace(/<\/?[a-z][\w:-]*(?:\s[^<>]*?)?\s*\/?>/gi, '');
  }
  return decodeDescriptionEntities(value)
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function fetchGreenhouseJD(company, id) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${company}/jobs/${id}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const text = greenhouseDescriptionText(data.content);
  const title = data.title || 'Unknown Role';
  const location = data.location?.name || 'Unknown';
  return { title, location, text };
}

async function fetchAshbyJD(company, id) {
  // Ashby individual job via GraphQL — decode URL-encoded company names (e.g. resolve%20ai)
  const companyDecoded = decodeURIComponent(company);
  const query = `query JobPostingWithTeams($organizationHostedJobsPageName: String!, $jobPostingId: String!) {
    jobPosting(organizationHostedJobsPageName: $organizationHostedJobsPageName, jobPostingId: $jobPostingId) {
      title locationName descriptionHtml
    }
  }`;
  const res = await fetch('https://jobs.ashbyhq.com/api/non-user-graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Referer': `https://jobs.ashbyhq.com/${companyDecoded}/${id}`,
      'User-Agent': 'Mozilla/5.0',
    },
    body: JSON.stringify({ operationName: 'JobPostingWithTeams', variables: { organizationHostedJobsPageName: companyDecoded, jobPostingId: id }, query }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const jp = data.data?.jobPosting;
  if (!jp) throw new Error('No jobPosting in response');
  const text = (jp.descriptionHtml || '').replace(/<[^>]+>/g, ' ').replace(/\s{2,}/g, '\n').trim();
  return { title: jp.title || 'Unknown Role', location: jp.locationName || 'Unknown', text };
}

async function fetchLeverJD(company, id) {
  const url = `https://api.lever.co/v0/postings/${company}/${id}?mode=json`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const lists = (data.lists || []).map(l => {
    const items = Array.isArray(l.content) ? l.content : (typeof l.content === 'string' ? [l.content] : []);
    return `**${l.text}**\n${items.map(i => `- ${i.replace(/<[^>]+>/g,'').trim()}`).join('\n')}`;
  }).join('\n\n');
  const desc  = (data.descriptionPlain || data.description || '').replace(/<[^>]+>/g,' ').replace(/\s{2,}/g,'\n').trim();
  return { title: data.text || 'Unknown Role', location: data.categories?.location || 'Unknown', text: [desc, lists].filter(Boolean).join('\n\n') };
}

async function fetchLinkedInJD(id) {
  const url = `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${id}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', 'Accept-Language': 'en-US,en;q=0.9' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();

  const titleM = html.match(/class="top-card-layout__title[^"]*"[^>]*>\s*([^<]+)/i) ||
                 html.match(/"jobTitle":"([^"]+)"/i);
  const title  = titleM?.[1]?.trim() || 'Unknown Role';

  const coM    = html.match(/class="topcard__org-name-link[^"]*"[^>]*>\s*([^<]+)/i) ||
                 html.match(/"hiringOrganization"[^}]+"name":"([^"]+)"/i);
  const company = coM?.[1]?.trim() || 'Unknown';

  const locM   = html.match(/class="topcard__flavor topcard__flavor--bullet"[^>]*>\s*([^<]+)/i);
  const location = locM?.[1]?.trim() || 'Unknown';

  const descM  = html.match(/show-more-less-html__markup[^>]*>([\s\S]*?)<\/div>/i);
  const text   = descM ? descM[1].replace(/<[^>]+>/g, ' ').replace(/\s{2,}/g, '\n').trim() : '';

  if (!text) throw new Error('No description found in LinkedIn response');
  return { title, company, location, text };
}

async function fetchWorkdayJD(parsedUrl) {
  // Fetch the job page — Workday embeds JSON-LD with full job details
  const res = await fetch(parsedUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36', 'Accept': 'text/html' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();

  const scripts = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
  for (const s of scripts) {
    try {
      const data = JSON.parse(s[1]);
      if (data['@type'] === 'JobPosting' || data.title) {
        const text = (data.description || '').replace(/<[^>]+>/g, ' ').replace(/\s{2,}/g, '\n').trim();
        const location = Array.isArray(data.jobLocation)
          ? data.jobLocation.map(l => l.address?.addressLocality || l.address?.addressRegion || '').filter(Boolean).join(', ')
          : data.jobLocation?.address?.addressLocality || 'Unknown';
        return { title: data.title || 'Unknown Role', location, text };
      }
    } catch (_) {}
  }
  throw new Error('No JSON-LD JobPosting found in Workday page');
}

async function fetchSmartRecruitersJD(company, id) {
  const url = `https://api.smartrecruiters.com/v1/companies/${company}/postings/${id}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const sections = data.jobAd?.sections || {};
  const parts = [
    sections.jobDescription?.text || '',
    sections.qualifications?.text || '',
    sections.additionalInformation?.text || '',
  ].filter(Boolean).map(s => s.replace(/<[^>]+>/g, ' ').replace(/\s{2,}/g, '\n').trim());
  const text = parts.join('\n\n');
  const location = [data.location?.city, data.location?.country].filter(Boolean).join(', ') || 'Unknown';
  return { title: data.name || 'Unknown Role', location, text };
}

async function fetchDiceJD(id) {
  const url = `https://www.dice.com/job-detail/${id}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();

  const scripts = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
  for (const s of scripts) {
    try {
      const data = JSON.parse(s[1]);
      if (data['@type'] === 'JobPosting' || data.title) {
        const text = (data.description || '').replace(/<[^>]+>/g, ' ').replace(/\s{2,}/g, '\n').trim();
        const location = data.jobLocation?.address?.addressLocality ||
                         data.jobLocation?.address?.addressRegion || 'Unknown';
        return { title: data.title || 'Unknown Role', location, text };
      }
    } catch (_) {}
  }
  throw new Error('No JSON-LD JobPosting found in Dice page');
}

// ── Main ───────────────────────────────────────────────────────────────────────

const pipeline = TARGET_URL && !fs.existsSync(PIPELINE) ? '' : fs.readFileSync(PIPELINE, 'utf8');
const freshLines = TARGET_URL
  ? [pipeline.split('\n').find(line=>line.match(/https?:\/\/[^\s|]+/)?.[0]===TARGET_URL) || `- [ ] ${TARGET_URL}`]
  : pipeline.split('\n').filter(l => l.startsWith('- [ ]'));

let attempted = 0, succeeded = 0, skipped = 0, failed = 0;
const failures = [];

for (const line of freshLines) {
  const urlMatch = line.match(/https?:\/\/[^\s|]+/);
  if (!urlMatch) continue;
  const url = urlMatch[0].trim();

  const parsed = parseEntry(url);
  if (!parsed) { skipped++; continue; } // Jobvite/Workable/custom — still needs browser

  const outFile = workspaceFile(RUNTIME,'jds', `${parsed.ats.replace('-custom','')}-${parsed.id}.md`);
  if (!FORCE && fs.existsSync(outFile)) { skipped++; continue; } // already fetched

  attempted++;
  if (DRY_RUN) {
    console.log(`  [dry-run] would fetch ${parsed.ats} ${parsed.company || ''}/${parsed.id}`);
    continue;
  }

  try {
    let result;
    if (parsed.ats === 'greenhouse' || parsed.ats === 'greenhouse-custom') {
      result = await fetchGreenhouseJD(parsed.company, parsed.id);
    } else if (parsed.ats === 'ashby') {
      result = await fetchAshbyJD(parsed.company, parsed.id);
    } else if (parsed.ats === 'lever') {
      result = await fetchLeverJD(parsed.company, parsed.id);
    } else if (parsed.ats === 'linkedin') {
      result = await fetchLinkedInJD(parsed.id);
      result.company = result.company || parsed.company;
    } else if (parsed.ats === 'workday') {
      result = await fetchWorkdayJD(url);
      result.company = parsed.company;
    } else if (parsed.ats === 'smartrecruiters') {
      result = await fetchSmartRecruitersJD(parsed.company, parsed.id);
    } else if (parsed.ats === 'dice') {
      result = await fetchDiceJD(parsed.id);
      result.company = 'dice';
    }

    const displayCompany = result.company || parsed.company || parsed.ats;
    const md = `# ${result.title} — ${displayCompany}\n**URL:** ${url}\n**Fetched:** ${today}\n**Source:** ${parsed.ats}\n**Location:** ${result.location}\n\n---\n\n${result.text}\n`;
    fs.writeFileSync(outFile, md);
    succeeded++;
    console.log(`  ✅ ${parsed.ats} ${displayCompany}/${parsed.id} → ${path.basename(outFile)}`);
  } catch (err) {
    failed++;
    failures.push({ url, reason: err.message });
    console.error(`  ❌ ${parsed.ats} ${parsed.company || ''}/${parsed.id}: ${err.message}`);
  }

  // Polite delay — LinkedIn and Workday need slightly longer gaps to avoid rate limiting
  const delay = (parsed.ats === 'linkedin' || parsed.ats === 'workday') ? 400 : 150;
  await new Promise(r => setTimeout(r, delay));
}

console.log('');
console.log('FETCH COMPLETE');
console.log(`Attempted: ${attempted}`);
console.log(`Successful: ${succeeded} → jds/ written`);
console.log(`Skipped (cached/non-API): ${skipped}`);
console.log(`Failed: ${failed}`);
if (failures.length > 0) {
  console.log('Failures:');
  failures.forEach(f => console.log(`  [!] ${f.url} — ${f.reason}`));
}
if(TARGET_URL&&failed>0)process.exitCode=1;
