#!/usr/bin/env node
import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment, sourceAllowsCompany, workspaceFile } from './lib/runtime-context.mjs';
/**
 * company-careers-scanner.mjs
 * Scrapes configured job postings directly from company ATS APIs.
 * Supports: Greenhouse, Ashby, Lever, Workday, Workable, Rippling, Netflix/Eightfold
 * Deduplicates against pipeline.md and job-fingerprints.md
 *
 * Usage:
 *   node company-careers-scanner.mjs              # scan all companies
 *   node company-careers-scanner.mjs --company vercel  # scan one company
 *   node company-careers-scanner.mjs --dry-run   # preview without writing
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';

const RUNTIME = scannerRuntime(import.meta.url,{deferDryRun:true});
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;
const PIPELINE_PATH = path.join(__dirname, 'data/pipeline.md');
const FINGERPRINTS_PATH = path.join(__dirname, 'data/job-fingerprints.md');

// ─── Company Registry ─────────────────────────────────────────────────────────
// ats:       'greenhouse' | 'ashby' | 'lever' | 'manual'
// slug:      identifier used in the ATS API URL
// label:     display name for pipeline.md entries
// notes:     optional context
const COMPANIES = RUNTIME.legacy ? loadLegacyCompanyInventory() : [];
// -- auto-register filter insertion point --

function loadLegacyCompanyInventory() {
  const file=workspaceFile(RUNTIME,'config/legacy-company-inventory.json');
  if(!fs.existsSync(file))return [];
  const records=JSON.parse(fs.readFileSync(file,'utf8'));
  const allowed=new Set(['label','ats','slug','notes','tenant','wd','board','url','companyId','feedUrl']);
  const providers=new Set(['greenhouse','ashby','lever','workday','workable','rippling','netflix','manual','amazon','linkedin','smartrecruiters','breezy','pinpoint','recruitee','gem','teamtailor','rss']);
  if(!Array.isArray(records))throw new Error('Legacy company inventory must be an array.');
  for(const record of records) {
    if(!record||typeof record!=='object'||Array.isArray(record)||typeof record.label!=='string'||!record.label.trim()||!providers.has(record.ats))throw new Error('Invalid legacy company inventory record.');
    for(const [key,value] of Object.entries(record)) {
      if(!allowed.has(key))throw new Error(`Unsupported legacy company inventory field: ${key}`);
      if(key==='companyId') {if(!/^\d+$/.test(String(value)))throw new Error('Legacy inventory companyId must be numeric.');}
      else if(typeof value!=='string'||/[\r\n\0]/.test(value))throw new Error(`Invalid legacy company inventory field: ${key}`);
      if(['url','feedUrl'].includes(key)) {let url;try{url=new URL(value);}catch{throw new Error('Invalid legacy inventory public URL.');}if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('Legacy inventory URLs must be public HTTP(S) URLs without credentials.');}
    }
    if(['greenhouse','ashby','lever','workable','rippling','smartrecruiters','breezy','pinpoint','recruitee','gem','teamtailor'].includes(record.ats)&&!record.slug)throw new Error('Legacy inventory ATS record requires its slug.');
    if(record.ats==='workday'&&![record.tenant,record.wd,record.board].every(value=>typeof value==='string'&&value))throw new Error('Legacy inventory Workday record requires tenant, wd and board.');
    if(record.ats==='linkedin'&&!record.companyId)throw new Error('Legacy inventory LinkedIn record requires companyId.');
    if(record.ats==='rss'&&!record.feedUrl)throw new Error('Legacy inventory RSS record requires feedUrl.');
  }
  return records;
}
const SELECTED_COMPANIES = RUNTIME.legacy ? COMPANIES : loadLegacyCompanyInventory();

// ─── portals.yml dynamic loader ───────────────────────────────────────────────
// Reads tracked_companies from portals.yml and adds entries not already in COMPANIES.
// Supports: greenhouse_api, ashby_api, lever_api, workday, rippling, workable,
//           smartrecruiters, breezy, pinpoint
function loadPortalsCompanies() {
  const portalsPath = path.join(__dirname, 'portals.yml');
  if (!fs.existsSync(portalsPath)) return [];
  let parsed;
  try { parsed = yaml.load(fs.readFileSync(portalsPath, 'utf8')); } catch { return []; }
  const entries = parsed?.tracked_companies || [];
  const existingLabels = new Set(SELECTED_COMPANIES.map(c => c.label.toLowerCase().trim()));
  const result = [];
  for (const e of entries) {
    if (!e?.name || typeof e.name !== 'string' || e.enabled === false) continue;
    if(!e.scan_method) {
      const url=e.careers_url||'';
      if(/greenhouse\.io/.test(url)){e.scan_method='greenhouse_api';const slug=url.match(/greenhouse\.io\/([^/?#]+)/)?.[1];if(slug)e.api=`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`;}
      else if(/ashbyhq\.com/.test(url)){e.scan_method='ashby_api';const slug=url.match(/ashbyhq\.com\/([^/?#]+)/)?.[1];if(slug)e.api=`https://api.ashbyhq.com/posting-api/job-board/${slug}`;}
      else if(/lever\.co/.test(url)){e.scan_method='lever_api';const slug=url.match(/lever\.co\/([^/?#]+)/)?.[1];if(slug)e.api=`https://api.lever.co/v0/postings/${slug}`;}
      else if(e.ats==='workday')e.scan_method='workday';
      else continue;
    }
    if (existingLabels.has(e.name.toLowerCase().trim())) continue;
    const company = { label: e.name, notes: e.notes || 'from portals.yml' };
    switch (e.scan_method) {
      case 'greenhouse_api': {
        const m = (e.api || '').match(/\/boards\/([^/]+)\/jobs/);
        if (!m) continue;
        company.ats = 'greenhouse'; company.slug = m[1]; break;
      }
      case 'ashby_api': {
        const m = (e.api || '').match(/job-board\/(.+)$/);
        if (!m) continue;
        company.ats = 'ashby'; company.slug = m[1]; break;
      }
      case 'lever_api': {
        const m = (e.api || '').match(/postings\/([^?/]+)/);
        if (!m) continue;
        company.ats = 'lever'; company.slug = m[1]; break;
      }
      case 'workday': {
        if (!e.workday_tenant || !e.workday_subdomain || !e.workday_board) continue;
        company.ats = 'workday'; company.tenant = e.workday_tenant;
        company.wd = e.workday_subdomain; company.board = e.workday_board; break;
      }
      case 'rippling': {
        const m = (e.careers_url || '').match(/ats\.rippling\.com\/([^/]+)/);
        if (!m) continue;
        company.ats = 'rippling'; company.slug = m[1]; break;
      }
      case 'workable': {
        const m = (e.api || '').match(/accounts\/([^/]+)\/jobs/) ||
                  (e.careers_url || '').match(/workable\.com\/([^/]+)/);
        if (!m) continue;
        company.ats = 'workable'; company.slug = m[1]; break;
      }
      case 'smartrecruiters': {
        if (!e.smartrecruiters_slug) continue;
        company.ats = 'smartrecruiters'; company.slug = e.smartrecruiters_slug; break;
      }
      case 'breezy': {
        const m = (e.api || e.careers_url || '').match(/([^./]+)\.breezy\.hr/);
        if (!m) continue;
        company.ats = 'breezy'; company.slug = m[1]; break;
      }
      case 'pinpoint': {
        const m = (e.api || e.careers_url || '').match(/([^./]+)\.pinpointhq\.com/);
        if (!m) continue;
        company.ats = 'pinpoint'; company.slug = m[1]; break;
      }
      case 'recruitee': {
        const m = (e.api || e.careers_url || '').match(/([^./]+)\.recruitee\.com/);
        if (!m) continue;
        company.ats = 'recruitee'; company.slug = m[1]; break;
      }
      case 'gem': {
        if (!e.gem_slug) continue;
        company.ats = 'gem'; company.slug = e.gem_slug; break;
      }
      case 'teamtailor': {
        if (!e.teamtailor_slug) continue;
        company.ats = 'teamtailor'; company.slug = e.teamtailor_slug; break;
      }
      case 'rss': {
        if (!e.rss_feed) continue;
        company.ats = 'rss'; company.feedUrl = e.rss_feed; break;
      }
      default: continue;
    }
    if(!sourceAllowsCompany(RUNTIME,company.ats,company.label))continue;
    result.push(company);
    existingLabels.add(e.name.toLowerCase().trim());
  }
  return result;
}

// ─── Filters ──────────────────────────────────────────────────────────────────

// Must have security signal in title
const SECURITY_REGEX = /(security|appsec|pentest|red.?team|vulnerab|offensive|threat.model|devsecops|privacy.engi|sast|dast|bug.bounty|cryptograph|infosec|cloud.sec|product.sec|identity.sec|ai.sec|llm.sec)/i;

// Hard drop — unambiguously ineligible regardless of other signals
const SKIP_SENIORITY = /\b(director|vp |vice president|head of|principal|distinguished|fellow|staff |intern|apprentice)\b/i;
const SKIP_ARCHETYPE = /\b(grc analyst|compliance analyst|soc analyst|threat intelligence analyst|security compliance manager)\b/i;
const SKIP_LOCATION  = /\b(london|berlin|singapore|sydney|dublin|amsterdam|paris|toronto|vancouver|montreal|ottawa)\b/i;

function shouldSkip(job) {
  if (SKIP_SENIORITY.test(job.title)) return `seniority: ${job.title}`;
  if (SKIP_ARCHETYPE.test(job.title)) return `archetype: ${job.title}`;
  if (SKIP_LOCATION.test(job.location)) return `location: ${job.location}`;
  return null;
}

// ─── ATS Fetchers ─────────────────────────────────────────────────────────────

// Jobs older than this are stale — skip to avoid evaluating expired postings.
// 30 days for company-direct ATS (jobs stay open longer than aggregator listings).
const FRESHNESS_DAYS = Number(sourceValue(RUNTIME,'JOB_SCAN_DAYS',30));
const FRESHNESS_MS   = FRESHNESS_DAYS * 24 * 60 * 60 * 1000;

function isFresh(dateStr) {
  if (!dateStr) return true; // no date = assume fresh (don't drop on missing data)
  const age = Date.now() - new Date(dateStr).getTime();
  return age <= FRESHNESS_MS;
}

async function fetchGreenhouse(slug) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`Greenhouse ${slug}: HTTP ${res.status}`);
  const data = await res.json();
  return (data.jobs || []).map(j => ({
    title: j.title,
    location: j.location?.name || 'Unknown',
    url: j.absolute_url || `https://job-boards.greenhouse.io/${slug}/jobs/${j.id}`,
    id: String(j.id),
    postedAt: j.updated_at || null,
  }));
}

async function fetchAshby(slug) {
  const query = `query ApiJobBoardWithTeams($organizationHostedJobsPageName: String!) {
    jobBoard: jobBoardWithTeams(organizationHostedJobsPageName: $organizationHostedJobsPageName) {
      jobPostings { id title locationName employmentType publishedDate }
    }
  }`;
  const res = await fetch('https://jobs.ashbyhq.com/api/non-user-graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Referer': `https://jobs.ashbyhq.com/${slug}`,
      'User-Agent': 'Mozilla/5.0',
    },
    body: JSON.stringify({
      operationName: 'ApiJobBoardWithTeams',
      variables: { organizationHostedJobsPageName: slug },
      query,
    }),
  });
  if (!res.ok) throw new Error(`Ashby ${slug}: HTTP ${res.status}`);
  const data = await res.json();
  const postings = data.data?.jobBoard?.jobPostings || [];
  return postings.map(j => ({
    title: j.title,
    location: j.locationName || 'Unknown',
    url: `https://jobs.ashbyhq.com/${slug}/${j.id}`,
    id: j.id,
    postedAt: j.publishedDate || null,
  }));
}

async function fetchLever(slug) {
  const url = `https://api.lever.co/v0/postings/${slug}?mode=json`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`Lever ${slug}: HTTP ${res.status}`);
  const data = await res.json();
  return (data || []).map(j => ({
    title: j.text,
    location: j.categories?.location || j.workplaceType || 'Unknown',
    url: j.hostedUrl || `https://jobs.lever.co/${slug}/${j.id}`,
    id: j.id,
    postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null, // Lever uses Unix ms
  }));
}

/**
 * Workday CXS POST API
 * Endpoint: POST https://{tenant}.{wd}.myworkdayjobs.com/wday/cxs/{tenant}/{board}/jobs
 * Returns: { total, jobPostings: [{ title, externalPath, locationsText, postedOn, bulletFields }] }
 *   - externalPath: "/job/{location}/{slug}_{jobId}"  (jobId = last segment after underscore)
 *   - postedOn: human string like "Posted Today" / "Posted 5 Days Ago" — no ISO date available
 *   - bulletFields: [priority, jobId]
 * Pagination: pass { offset: N } in body (increments of `limit`).
 */
async function fetchWorkday(tenant, wd, board) {
  const baseUrl = `https://${tenant}.${wd}.myworkdayjobs.com`;
  const apiUrl  = `${baseUrl}/wday/cxs/${tenant}/${board}/jobs`;
  const jobs = [];
  let offset = 0;
  const limit = 20;

  while (true) {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
      body: JSON.stringify({ limit, offset, searchText: '', appliedFacets: {} }),
    });
    if (!res.ok) throw new Error(`Workday ${tenant}/${board}: HTTP ${res.status}`);
    const data = await res.json();
    const postings = data.jobPostings || [];
    for (const j of postings) {
      // externalPath: "/job/Seattle/Senior-Engineer_RP1037235-1"
      // Extract jobId = last path segment after final underscore (strip trailing -N suffix)
      const pathParts = (j.externalPath || '').split('/');
      const slug = pathParts[pathParts.length - 1] || '';
      const idMatch = slug.match(/_([A-Z0-9]+-?\d*)$/);
      const jobId = idMatch ? idMatch[1].replace(/-\d+$/, '') : slug;
      jobs.push({
        title:    j.title,
        location: j.locationsText || 'Unknown',
        url:      `${baseUrl}/en-US/${board}${j.externalPath}`,
        id:       jobId,
        postedAt: null, // Workday only exposes "Posted N Days Ago" text — no ISO date
      });
    }
    if (offset + limit >= (data.total || 0)) break;
    offset += limit;
  }
  return jobs;
}

/**
 * Workable v3 POST API
 * Endpoint: POST https://apply.workable.com/api/v3/accounts/{slug}/jobs
 * Body: { query, location, department, worktype, remote } (all optional, pass empty arrays)
 * Returns: { total, results: [...], nextPage }
 *   - results[].shortcode  → used to build job URL
 *   - results[].published  → ISO date string
 *   - results[].location   → { country, city, region }
 *   - results[].workplace  → "remote" | "onsite" | "hybrid"
 * Pagination: cursor-based via `token` field (pass nextPage value as `token` in next request).
 */
async function fetchWorkable(slug) {
  const apiUrl = `https://apply.workable.com/api/v3/accounts/${slug}/jobs`;
  const jobs = [];
  let token = undefined;

  while (true) {
    const body = { query: '', location: [], department: [], worktype: [], remote: [] };
    if (token) body.token = token;

    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Workable ${slug}: HTTP ${res.status}`);
    const data = await res.json();

    for (const j of (data.results || [])) {
      const loc = j.location || {};
      const locationStr = [loc.city, loc.region, loc.country].filter(Boolean).join(', ')
        || j.workplace || 'Unknown';
      jobs.push({
        title:    j.title,
        location: locationStr,
        url:      `https://apply.workable.com/${slug}/j/${j.shortcode}`,
        id:       j.shortcode,
        postedAt: j.published || null,
      });
    }

    if (!data.nextPage) break;
    token = data.nextPage;
  }
  return jobs;
}

/**
 * Rippling ATS — SSR scrape
 * Rippling embeds all job data in the page's __NEXT_DATA__ JSON blob.
 * There is no public REST/GraphQL API; the server-side rendered HTML is the source.
 * Endpoint: GET https://ats.rippling.com/{slug}/jobs
 * Data path: __NEXT_DATA__ → props.pageProps.dehydratedState.queries[job-posts query].state.data.items
 * Each item: { id, name, url, department: { name }, locations: [{ name, country, workplaceType }] }
 * No postedAt field available from this endpoint.
 */
async function fetchRippling(slug) {
  const pageUrl = `https://ats.rippling.com/${slug}/jobs`;
  const res = await fetch(pageUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'text/html' },
  });
  if (!res.ok) throw new Error(`Rippling ${slug}: HTTP ${res.status}`);
  const html = await res.text();

  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) throw new Error(`Rippling ${slug}: __NEXT_DATA__ not found in page`);

  const nextData = JSON.parse(match[1]);
  const queries  = nextData?.props?.pageProps?.dehydratedState?.queries || [];
  const jobQuery = queries.find(q => Array.isArray(q.queryKey) && q.queryKey.includes('job-posts'));
  if (!jobQuery) throw new Error(`Rippling ${slug}: job-posts query not found in SSR data`);

  const items = jobQuery.state?.data?.items || [];
  return items.map(j => {
    const loc = (j.locations || [])[0];
    const locationStr = loc?.name || loc?.country || 'Unknown';
    return {
      title:    j.name,
      location: locationStr,
      url:      j.url || `https://ats.rippling.com/${slug}/jobs/${j.id}`,
      id:       j.id,
      postedAt: null, // not available in SSR payload
    };
  });
}

/**
 * Netflix / Eightfold AI
 * Endpoint: GET https://explore.jobs.netflix.net/api/apply/v2/jobs
 * Params: domain=netflix.com, query=security, num_jobs=N, location, page
 * Returns: { positions: [...], count }
 * positions[]: { id, name, location, canonicalPositionUrl, t_update (Unix seconds), ats_job_id }
 */
// ─── Amazon Jobs ──────────────────────────────────────────────────────────────
// Confirmed working: GET amazon.jobs/en/search.json returns { hits, jobs: [...] }
// Fields used: title, job_path, location, company_name, posted_date
async function fetchAmazon() {
  const BASE = 'https://www.amazon.jobs';
  const jobs = [];
  const QUERIES = (RUNTIME.source ? RUNTIME.source.resolved.queries : ['security engineer', 'application security', 'penetration tester']);

  for (const q of QUERIES) {
    let offset = 0;
    while (true) {
      const params = new URLSearchParams({
        base_query:   q,
        country:      'USA',
        result_limit: '100',
        offset:       String(offset),
      });
      const res = await fetch(`${BASE}/en/search.json?${params}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (!res.ok) throw new Error(`Amazon: HTTP ${res.status}`);
      const data = await res.json();
      const batch = data.jobs || [];
      if (batch.length === 0) break;
      for (const j of batch) {
        jobs.push({
          title:    j.title,
          location: j.location || 'Unknown',
          url:      `${BASE}${j.job_path}`,
          id:       String(j.id || j.id_icims || ''),
          postedAt: j.posted_date || null,
        });
      }
      if (batch.length < 100) break;
      offset += 100;
      await new Promise(r => setTimeout(r, 400));
    }
    await new Promise(r => setTimeout(r, 600));
  }
  // Dedup by URL within this fetch
  const seen = new Set();
  return jobs.filter(j => { const k = j.url; if (seen.has(k)) return false; seen.add(k); return true; });
}

// ─── LinkedIn (company careers) ───────────────────────────────────────────────
// Uses LinkedIn's guest job search API filtered to a single company ID.
// Returns HTML fragments — parse job ID, title, location from the card markup.
async function fetchLinkedIn(companyId) {
  const BASE = 'https://www.linkedin.com';
  const jobs = [];
  const QUERIES = (RUNTIME.source ? RUNTIME.source.resolved.queries : ['security engineer', 'application security']);

  for (const q of QUERIES) {
    let start = 0;
    while (true) {
      const params = new URLSearchParams({ keywords: q, f_C: String(companyId), start: String(start) });
      const res = await fetch(`${BASE}/jobs-guest/jobs/api/seeMoreJobPostings/search?${params}`, {
        headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'text/html' },
      });
      if (!res.ok) break;
      const html = await res.text();
      if (!html.trim() || html.trim() === '{}') break;

      // Extract job IDs from data-entity-urn
      const ids    = [...html.matchAll(/data-entity-urn="urn:li:jobPosting:(\d+)"/g)].map(m => m[1]);
      const titles = [...html.matchAll(/<h3[^>]*class="[^"]*base-search-card__title[^"]*"[^>]*>\s*([^<]+)\s*<\/h3>/g)].map(m => m[1].trim());
      const locs   = [...html.matchAll(/<span[^>]*class="[^"]*job-search-card__location[^"]*"[^>]*>\s*([^<]+)\s*<\/span>/g)].map(m => m[1].trim());

      if (ids.length === 0) break;
      for (let i = 0; i < ids.length; i++) {
        jobs.push({
          title:    titles[i] || 'Unknown',
          location: locs[i]   || 'Unknown',
          url:      `${BASE}/jobs/view/${ids[i]}`,
          id:       ids[i],
          postedAt: null,
        });
      }
      if (ids.length < 25) break;
      start += 25;
      await new Promise(r => setTimeout(r, 500));
    }
    await new Promise(r => setTimeout(r, 600));
  }
  const seen = new Set();
  return jobs.filter(j => { if (seen.has(j.url)) return false; seen.add(j.url); return true; });
}

async function fetchNetflix() {
  const baseUrl = 'https://explore.jobs.netflix.net/api/apply/v2/jobs';
  const jobs = [];
  let page = 1;
  const num_jobs = 20;

  while (true) {
    const params = new URLSearchParams({
      domain:   'netflix.com',
      query:    'security',
      num_jobs: String(num_jobs),
      location: '',
      page:     String(page),
    });
    const res = await fetch(`${baseUrl}?${params}`, {
      headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) throw new Error(`Netflix/Eightfold: HTTP ${res.status}`);
    const data = await res.json();

    const positions = data.positions || [];
    if (positions.length === 0) break;

    for (const j of positions) {
      jobs.push({
        title:    j.name,
        location: j.location || 'Unknown',
        url:      j.canonicalPositionUrl || `https://explore.jobs.netflix.net/careers/job/${j.id}`,
        id:       String(j.ats_job_id || j.id),
        postedAt: j.t_update ? new Date(j.t_update * 1000).toISOString() : null,
      });
    }

    // Eightfold paginates by page; stop when we get fewer than requested
    if (positions.length < num_jobs) break;
    page++;
  }
  return jobs;
}

async function fetchSmartRecruiters(slug) {
  const jobs = [];
  let offset = 0;
  const limit = 100;
  while (true) {
    const res = await fetch(`https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=${limit}&offset=${offset}`);
    if (!res.ok) break;
    const data = await res.json();
    const items = data.content || [];
    for (const j of items) {
      jobs.push({
        title: j.name,
        url: `https://jobs.smartrecruiters.com/${slug}/${j.id}`,
        location: j.location?.city || j.location?.country || 'Unknown',
        postedAt: j.releasedDate || null,
      });
    }
    if (items.length < limit) break;
    offset += limit;
  }
  return jobs;
}

async function fetchBreezy(slug) {
  const res = await fetch(`https://${slug}.breezy.hr/json`);
  if (!res.ok) return [];
  const data = await res.json();
  return (data || []).map(j => ({
    title: j.name,
    url: `https://${slug}.breezy.hr/p/${j.id}`,
    location: j.location?.name || 'Unknown',
    postedAt: j.updated_date || null,
  }));
}

async function fetchPinpoint(slug) {
  const res = await fetch(`https://${slug}.pinpointhq.com/api/v1/jobs`);
  if (!res.ok) return [];
  const data = await res.json();
  return (data?.data || []).map(j => ({
    title: j.attributes?.title || j.attributes?.job_title,
    url: `https://${slug}.pinpointhq.com/jobs/${j.id}`,
    location: j.attributes?.location || 'Unknown',
    postedAt: j.attributes?.published_at || null,
  }));
}

async function fetchRecruitee(slug) {
  const res = await fetch(`https://${slug}.recruitee.com/api/offers/`, {
    headers: { 'Accept': 'application/json' },
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data?.offers || []).map(j => ({
    title: j.title,
    url: j.careers_url || `https://${slug}.recruitee.com/o/${j.slug}`,
    location: j.city || j.location || 'Unknown',
    postedAt: j.published_at || null,
  }));
}

async function fetchGem(slug) {
  // Gem ATS serves SSR HTML — extract jobs from JSON-LD or embedded __NEXT_DATA__
  const res = await fetch(`https://jobs.gem.com/${slug}`, {
    headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'text/html' },
  });
  if (!res.ok) return [];
  const html = await res.text();
  // Try __NEXT_DATA__ first
  const nd = html.match(/<script id="__NEXT_DATA__[^>]*>([\s\S]+?)<\/script>/);
  if (nd) {
    try {
      const data = JSON.parse(nd[1]);
      const jobs = data?.props?.pageProps?.jobs || data?.props?.pageProps?.openings || [];
      return jobs.map(j => ({
        title: j.title || j.name,
        url: j.applyUrl || j.url || `https://jobs.gem.com/${slug}/${j.id}`,
        location: j.location || j.remote ? 'Remote' : 'Unknown',
        postedAt: j.publishedAt || j.createdAt || null,
      }));
    } catch { /* fall through */ }
  }
  // Fallback: extract job links from HTML
  const jobs = [];
  for (const m of html.matchAll(/href="(\/[^"]*\/[^"]+)"[^>]*>([^<]{5,80})<\/a>/g)) {
    const path = m[1], title = m[2].trim();
    if (path.includes(slug) && title.length > 3) {
      jobs.push({ title, url: `https://jobs.gem.com${path}`, location: 'Unknown', postedAt: null });
    }
  }
  return jobs;
}

async function fetchTeamtailor(slug) {
  // Teamtailor public XML feed: /{company}.teamtailor.com/jobs.xml
  const xmlRes = await fetch(`https://${slug}.teamtailor.com/jobs.xml`, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  if (xmlRes.ok) {
    const xml = await xmlRes.text();
    const jobs = [];
    for (const m of xml.matchAll(/<item>([\s\S]+?)<\/item>/g)) {
      const item = m[1];
      const title = item.match(/<title><!\[CDATA\[([^\]]+)\]\]>/)?.[1] || item.match(/<title>([^<]+)<\/title>/)?.[1] || '';
      const link  = item.match(/<link><!\[CDATA\[([^\]]+)\]\]>/)?.[1] || item.match(/<link>([^<]+)<\/link>/)?.[1] || '';
      const pub   = item.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1] || null;
      if (title && link) jobs.push({ title: title.trim(), url: link.trim(), location: 'Unknown', postedAt: pub });
    }
    if (jobs.length > 0) return jobs;
  }
  // Fallback: JSON API (some Teamtailor boards expose this)
  const jsonRes = await fetch(`https://${slug}.teamtailor.com/jobs.json`, {
    headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' },
  });
  if (!jsonRes.ok) return [];
  const data = await jsonRes.json();
  return (Array.isArray(data) ? data : data?.jobs || []).map(j => ({
    title: j.title || j.name,
    url: j.absolute_url || j.url || `https://${slug}.teamtailor.com/jobs/${j.id}`,
    location: j.location?.name || j.location || 'Unknown',
    postedAt: j.updated_at || j.published_at || null,
  }));
}

async function fetchRSS(feedUrl, companyLabel) {
  const res = await fetch(feedUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) return [];
  const xml = await res.text();
  const jobs = [];
  for (const m of xml.matchAll(/<item>([\s\S]+?)<\/item>/g)) {
    const item = m[1];
    const title = (item.match(/<title><!\[CDATA\[([^\]]+)\]\]>/)?.[1] || item.match(/<title>([^<]+)<\/title>/)?.[1] || '').trim();
    const url   = (item.match(/<link>(https?:\/\/[^<]+)<\/link>/)?.[1] || item.match(/<guid[^>]*>(https?:\/\/[^<]+)<\/guid>/)?.[1] || '').trim();
    const pub   = item.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1] || null;
    if (title && url) jobs.push({ title, url, location: 'Unknown', postedAt: pub });
  }
  return jobs;
}

// ─── Dedup helpers ────────────────────────────────────────────────────────────

function loadExistingUrls() {
  const pipeline = fs.existsSync(PIPELINE_PATH) ? fs.readFileSync(PIPELINE_PATH, 'utf8') : '';
  const fingerprints = fs.existsSync(FINGERPRINTS_PATH) ? fs.readFileSync(FINGERPRINTS_PATH, 'utf8') : '';
  const combined = pipeline + fingerprints;
  const urls = new Set();
  for (const match of combined.matchAll(/https?:\/\/[^\s|)\]]+/g)) {
    urls.add(match[0].trim().replace(/\/$/, ''));
  }
  return urls;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

const args = RUNTIME.args;
const dryRun = args.includes('--dry-run');
const filterCompany = args.find(a => a.startsWith('--company=') || (args[args.indexOf(a) - 1] === '--company'))
  ? args[args.indexOf('--company') + 1]?.toLowerCase()
  : null;

const existingUrls = loadExistingUrls();
const today = new Date().toISOString().split('T')[0];
const newEntries = [];
const summary = [];

const portalsCompanies = loadPortalsCompanies();
const ALL_COMPANIES = [...SELECTED_COMPANIES, ...portalsCompanies].filter(company=>sourceAllowsCompany(RUNTIME,company.ats,company.label));
if(dryRun&&!RUNTIME.legacy){console.log(JSON.stringify({dry_run:true,profile_id:RUNTIME.profileId,source:"company-careers-scanner.mjs",searches:RUNTIME.source.resolved.searches,companies:ALL_COMPANIES.map(company=>company.label)},null,2));process.exit(0);}

const companies = filterCompany
  ? ALL_COMPANIES.filter(c => c.label.toLowerCase().includes(filterCompany))
  : ALL_COMPANIES;

// ─── Per-company fetch with timeout ──────────────────────────────────────────

const FETCH_TIMEOUT_MS = 15000; // 15s per company — skips dead/slow endpoints

async function fetchCompany(company) {
  if (company.ats === 'manual') return { skipped: true };
  const timer = AbortSignal.timeout ? null : null; // native timeout used inside each fetcher
  const withTimeout = (promise) => {
    let timeout;
    return Promise.race([promise,new Promise((_, reject)=>{timeout=setTimeout(()=>reject(new Error('timeout')),FETCH_TIMEOUT_MS);})]).finally(()=>clearTimeout(timeout));
  };
  let jobs = [];
  if      (company.ats === 'greenhouse')      jobs = await withTimeout(fetchGreenhouse(company.slug));
  else if (company.ats === 'ashby')           jobs = await withTimeout(fetchAshby(company.slug));
  else if (company.ats === 'lever')           jobs = await withTimeout(fetchLever(company.slug));
  else if (company.ats === 'workday')         jobs = await withTimeout(fetchWorkday(company.tenant, company.wd, company.board));
  else if (company.ats === 'workable')        jobs = await withTimeout(fetchWorkable(company.slug));
  else if (company.ats === 'rippling')        jobs = await withTimeout(fetchRippling(company.slug));
  else if (company.ats === 'netflix')         jobs = await withTimeout(fetchNetflix());
  else if (company.ats === 'amazon')          jobs = await withTimeout(fetchAmazon());
  else if (company.ats === 'linkedin')        jobs = await withTimeout(fetchLinkedIn(company.companyId));
  else if (company.ats === 'smartrecruiters') jobs = await withTimeout(fetchSmartRecruiters(company.slug));
  else if (company.ats === 'breezy')          jobs = await withTimeout(fetchBreezy(company.slug));
  else if (company.ats === 'pinpoint')        jobs = await withTimeout(fetchPinpoint(company.slug));
  else if (company.ats === 'recruitee')       jobs = await withTimeout(fetchRecruitee(company.slug));
  else if (company.ats === 'gem')             jobs = await withTimeout(fetchGem(company.slug));
  else if (company.ats === 'teamtailor')      jobs = await withTimeout(fetchTeamtailor(company.slug));
  else if (company.ats === 'rss')             jobs = await withTimeout(fetchRSS(company.feedUrl, company.label));
  return jobs;
}

// ─── Concurrent worker pool ───────────────────────────────────────────────────
// 25 workers in parallel → ~10,000 companies in ~8-12 minutes instead of 3 hours.

const CONCURRENCY = 25;
const queue = [...companies];
let processed = 0;
const total = companies.length;

async function worker() {
  while (queue.length > 0) {
    const company = queue.shift();
    if (!company) break;

    let jobs = [];
    try {
      const result = await fetchCompany(company);
      if (result?.skipped) { processed++; continue; }
      jobs = result;
    } catch (err) {
      recordSourceFailure(RUNTIME,company.label,err);
      summary.push({ company: company.label, status: 'error', message: err.message });
      processed++;
      continue;
    }

    const securityJobs = jobs.filter(j => j?.title && (RUNTIME.source ? sourceMatches(RUNTIME,j.title,company.label) : SECURITY_REGEX.test(j.title) && !shouldSkip(j)));
    const freshJobs    = securityJobs.filter(j => isFresh(j.postedAt));
    const staleCount   = securityJobs.length - freshJobs.length;
    const newJobs      = freshJobs.filter(j => j.url && !existingUrls.has(j.url.replace(/\/$/, '')));

    if (newJobs.length > 0) {
      const staleNote = staleCount > 0 ? ` | ${staleCount} stale` : '';
      console.log(`✅  ${company.label}: ${jobs.length} total | ${securityJobs.length} matching | ${newJobs.length} new${staleNote}`);
    }
    summary.push({ company: company.label, total: jobs.length, security: securityJobs.length, new: newJobs.length });

    for (const job of newJobs) {
      const entry = `- [ ] ${job.url} | ${company.label} | ${job.title} | ${job.location} | Found ${today} via company-careers-scanner`;
      newEntries.push(entry);
      existingUrls.add(job.url.replace(/\/$/, ''));
    }

    processed++;
    if (processed % 500 === 0) {
      process.stdout.write(`  … ${processed}/${total} companies scanned, ${newEntries.length} new roles so far\n`);
    }
  }
}

console.log(`Scanning ${total} companies with ${CONCURRENCY} parallel workers…`);
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(`\nScan complete: ${processed} companies processed.`);

// Dedup newEntries by URL (catches same-URL across concurrent workers)
const seenUrls = new Set();
const dedupedEntries = newEntries.filter(e => {
  const m = e.match(/https?:\/\/[^\s|]+/);
  if (!m) return true;
  if (seenUrls.has(m[0])) return false;
  seenUrls.add(m[0]);
  return true;
});

// ─── Write to pipeline.md ─────────────────────────────────────────────────────

if (dedupedEntries.length === 0) {
  console.log('\n✨ No new matching roles found across all companies.');
} else {
  console.log(`\n📋 ${dedupedEntries.length} new role(s) found:\n`);
  dedupedEntries.forEach(e => console.log(e));

  if (!dryRun) {
    const pipeline = fs.readFileSync(PIPELINE_PATH, 'utf8');
    const header = `\n## Company Careers Scan — ${today}\n\n`;
    fs.writeFileSync(PIPELINE_PATH, pipeline.trimEnd() + '\n' + header + dedupedEntries.join('\n') + '\n');
    console.log(`\n✅ Written to pipeline.md`);
  } else {
    console.log('\n[dry-run] Not writing to pipeline.md');
  }
}

// ─── Summary ─────────────────────────────────────────────────────────────────
const errored = summary.filter(s => s.status === 'error').length;
const withNew  = summary.filter(s => s.new > 0).length;
console.log(`\n── Summary ──────────────────────────────────────────────`);
console.log(`  Companies scanned: ${summary.length} | With new roles: ${withNew} | Errors: ${errored}`);
summary.filter(s => s.new > 0).forEach(s =>
  console.log(`  ✅ ${s.company}: ${s.security} matching, ${s.new} new`)
);
