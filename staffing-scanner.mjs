#!/usr/bin/env node
import { scannerRuntime, sourceTitleFilter, sourceSearches, sourceMatches, sourceValue, sourceBrowser, recordSourceFailure, childEnvironment } from './lib/runtime-context.mjs';
/**
 * staffing-scanner.mjs
 * Scrapes security job postings from staffing/consulting companies.
 * Tier 1: RSS feed (Matlen Silver)
 * Tier 2: Playwright SPA scraping (TEKsystems, Apex, Robert Half, Kforce, etc.)
 * Tier 3: Skipped (Manpower — API returns 422, SPA blocks fetch)
 *
 * Usage:
 *   node staffing-scanner.mjs              # scan all companies
 *   node staffing-scanner.mjs --dry-run    # preview without writing
 *   node staffing-scanner.mjs --company roberthalf  # scan one company
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const RUNTIME = scannerRuntime(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;

const __dirname = RUNTIME.workspaceRoot;
const PIPELINE_PATH     = path.join(__dirname, 'data/pipeline.md');
const FINGERPRINTS_PATH = path.join(__dirname, 'data/job-fingerprints.md');

// ─── Security filter ─────────────────────────────────────────────────────────

const SECURITY_REGEX = /(security|appsec|pentest|red.?team|vulnerab|offensive|threat.model|devsecops|privacy.engi|sast|dast|bug.bounty|cryptograph|infosec|cloud.sec|product.sec|identity.sec|ai.sec|llm.sec)/i;

// ─── Company registry ─────────────────────────────────────────────────────────

const RSS_COMPANIES = [
  {
    label: 'Matlen Silver',
    key:   'matlensilver',
    type:  'rss',
    url:   'https://www.matlensilver.com/wpjobboard/xml/rss/?filter=active',
  },
];

const PLAYWRIGHT_COMPANIES = [
  {
    label: 'TEKsystems',
    key:   'teksystems',
    type:  'playwright',
    url:   'https://www.teksystems.com/en/careers?q=security',
  },
  {
    label: 'Apex Systems',
    key:   'apexsystems',
    type:  'playwright',
    url:   'https://www.apexsystems.com/careers/search-jobs?keyword=security',
  },
  {
    label: 'Robert Half',
    key:   'roberthalf',
    type:  'playwright',
    url:   'https://www.roberthalf.com/us/en/jobs?q=security&remote=true',
  },
  {
    label: 'Kforce',
    key:   'kforce',
    type:  'playwright',
    url:   'https://www.kforce.com/search-jobs/?keyword=security',
  },
  {
    label: 'Eliassen Group',
    key:   'eliassen',
    type:  'playwright',
    url:   'https://www.eliassen.com/jobs?query=security',
  },
  {
    label: 'Motion Recruitment',
    key:   'motionrecruitment',
    type:  'playwright',
    url:   'https://motionrecruitment.com/tech-jobs?q=security',
  },
  {
    label: 'Akkodis',
    key:   'akkodis',
    type:  'playwright',
    url:   'https://www.akkodis.com/en-us/open-jobs?search=security',
  },
  {
    label: 'Randstad USA',
    key:   'randstad',
    type:  'playwright',
    url:   'https://www.randstadusa.com/jobs/?q=security',
  },
  {
    label: 'The Judge Group',
    key:   'judgegroup',
    type:  'playwright',
    url:   'https://www.judge.com/jobs/?search=security',
  },
  {
    label: 'Russell Tobin',
    key:   'russelltobin',
    type:  'playwright',
    url:   'https://www.russelltobin.com/jobs?q=security',
  },
  {
    label: 'Peer Consulting',
    key:   'peerconsulting',
    type:  'playwright',
    url:   'https://www.peerconsulting.com/job-search/?q=security',
  },
  {
    label: 'SGA Inc',
    key:   'sgainc',
    type:  'playwright',
    url:   'https://www.sgainc.com/job-search/?q=security',
  },
  {
    label: 'Experis',
    key:   'experis',
    type:  'playwright',
    url:   'https://www.experis.com/en/open-jobs?search=security',
  },
];

// ─── Dedup helpers ────────────────────────────────────────────────────────────

function loadExistingUrls() {
  const pipeline     = fs.existsSync(PIPELINE_PATH)     ? fs.readFileSync(PIPELINE_PATH, 'utf8')     : '';
  const fingerprints = fs.existsSync(FINGERPRINTS_PATH) ? fs.readFileSync(FINGERPRINTS_PATH, 'utf8') : '';
  const combined     = pipeline + fingerprints;
  const urls         = new Set();
  for (const match of combined.matchAll(/https?:\/\/[^\s|)\]]+/g)) {
    urls.add(match[0].trim().replace(/\/$/, ''));
  }
  return urls;
}

// ─── RSS fetcher (Tier 1) ─────────────────────────────────────────────────────

async function fetchRss(company) {
  const res = await fetch(company.url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; career-ops-scanner/1.0)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();

  const jobs = [];
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];

  for (const item of items) {
    const titleMatch = item.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
    const linkMatch  = item.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i)
                    || item.match(/<guid[^>]*>(?:<!\[CDATA\[)?(https?:\/\/[^\s<]+)(?:\]\]>)?<\/guid>/i);
    const locMatch   = item.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i);

    const title    = titleMatch ? titleMatch[1].trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : '';
    const url      = linkMatch  ? linkMatch[1].trim() : '';
    const location = locMatch   ? locMatch[1].replace(/<[^>]+>/g, '').trim().slice(0, 80) : 'N/A';

    if (title && url && url.startsWith('http')) {
      jobs.push({ title, url, location });
    }
  }

  return jobs;
}

// ─── Playwright scraper (Tier 2) ─────────────────────────────────────────────

const JOB_URL_PATTERN = /\/(job|jobs|career|careers|opening|openings|position|positions|role|roles|requisition|req)\//i;

async function scrapeWithPlaywright(page, company) {
  await page.goto(company.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  // Wait for JS to render job listings
  await page.waitForTimeout(3000);

  const jobs = await page.evaluate((jobUrlPattern) => {
    const results = new Map(); // url -> job object (dedup within page)

    // ── Strategy A: <a> tags with job-like URL patterns ──────────────────────
    const allLinks = Array.from(document.querySelectorAll('a[href]'));
    for (const a of allLinks) {
      const href = a.href || '';
      const text = a.textContent.trim().replace(/\s+/g, ' ');
      if (!href.startsWith('http')) continue;
      if (!text || text.length < 4 || text.length > 200) continue;
      const urlLower = href.toLowerCase();
      const hasJobPath = /\/(job|jobs|career|careers|opening|openings|position|positions|role|roles|requisition|req)s?[/\-_#?]/.test(urlLower)
                      || /[/\-_](\d{4,})([/\-_#?]|$)/.test(urlLower); // numeric job IDs
      if (!hasJobPath) continue;

      // Try to get a nearby location hint
      let location = 'N/A';
      const parent = a.closest('li, article, div[class*="job"], div[class*="result"], div[class*="card"], tr');
      if (parent) {
        const locEl = parent.querySelector('[class*="location"], [class*="loc"], [data-location], address');
        if (locEl) location = locEl.textContent.trim().slice(0, 80);
        else {
          // Fallback: any span/div text that looks like a city/state
          const spans = parent.querySelectorAll('span, div, td');
          for (const s of spans) {
            const t = s.textContent.trim();
            if (/\b[A-Z]{2}\b/.test(t) && t.length < 60 && s !== a) {
              location = t;
              break;
            }
          }
        }
      }

      if (!results.has(href)) {
        results.set(href, { title: text, url: href, location });
      }
    }

    // ── Strategy B: known job board selectors ────────────────────────────────
    const selectors = [
      '.job-listing', '.job-result', '.job-card', '.job-item',
      '[data-testid*="job"]', '[data-job]', 'li.job',
      '.search-result', '.result-item',
      'article[class*="job"]', 'article[class*="result"]',
      'tr[class*="job"]', 'tr[class*="result"]',
    ];
    for (const sel of selectors) {
      const els = document.querySelectorAll(sel);
      for (const el of els) {
        const link = el.querySelector('a[href]');
        if (!link) continue;
        const href = link.href;
        if (!href || !href.startsWith('http')) continue;
        if (results.has(href)) continue;
        const titleEl = el.querySelector('h1,h2,h3,h4,h5,strong,[class*="title"],[class*="name"]') || link;
        const title   = titleEl.textContent.trim().replace(/\s+/g, ' ').slice(0, 200);
        if (!title) continue;
        const locEl   = el.querySelector('[class*="location"],[class*="loc"],[data-location],address');
        const location = locEl ? locEl.textContent.trim().slice(0, 80) : 'N/A';
        results.set(href, { title, url: href, location });
      }
    }

    // ── Strategy C: title + page links filtered by document.title context ───
    // Only use as supplemental — add any job links not already captured
    const pageTitle = document.title.toLowerCase();
    const isJobPage = /job|career|hiring|position|opening/.test(pageTitle);
    if (isJobPage && results.size === 0) {
      for (const a of allLinks) {
        const href  = a.href;
        const text  = a.textContent.trim().replace(/\s+/g, ' ');
        if (!href.startsWith('http') || !text || text.length < 4) continue;
        // Any link text that could be a job title (has words, not nav/footer junk)
        if (text.split(' ').length >= 2 && text.split(' ').length <= 15) {
          if (!results.has(href)) {
            results.set(href, { title: text, url: href, location: 'N/A' });
          }
        }
      }
    }

    return Array.from(results.values());
  }, JOB_URL_PATTERN.source);

  return jobs;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

const args          = RUNTIME.args;
const dryRun        = args.includes('--dry-run');
const companyArg    = (() => {
  const idx = args.indexOf('--company');
  return idx !== -1 ? args[idx + 1]?.toLowerCase() : null;
})();

const existingUrls  = loadExistingUrls();
const today         = new Date().toISOString().split('T')[0];
const newEntries    = [];
const summary       = [];

// Filter companies if --company flag given
const allCompanies = RUNTIME.legacy ? [...RSS_COMPANIES, ...PLAYWRIGHT_COMPANIES] : (RUNTIME.source.resolved.portals.tracked_companies||[]).filter(c=>c.enabled!==false&&['staffing','staffing_rss','staffing_browser'].includes(c.source_type||c.scan_method)).map(c=>({label:c.name,key:c.name.toLowerCase().replace(/[^a-z0-9]/g,''),type:c.rss_feed?'rss':'playwright',url:c.rss_feed||c.careers_url}));
const companies     = companyArg
  ? allCompanies.filter(c => c.key.toLowerCase().includes(companyArg) || c.label.toLowerCase().includes(companyArg))
  : allCompanies;

// Partition
const rssCompanies       = companies.filter(c => c.type === 'rss');
const playwrightCompanies = companies.filter(c => c.type === 'playwright');

// ── Tier 1: RSS ───────────────────────────────────────────────────────────────

for (const company of rssCompanies) {
  let jobs = [];
  try {
    jobs = await fetchRss(company);
  } catch (err) {
    console.error(`❌  ${company.label}: ${err.message}`);
    summary.push({ company: company.label, status: 'error', message: err.message });
    continue;
  }

  const securityJobs = jobs.filter(j => (RUNTIME.source ? sourceMatches(RUNTIME,j.title,company.label) : SECURITY_REGEX.test(j.title)));
  const newJobs      = securityJobs.filter(j => !existingUrls.has(j.url.replace(/\/$/, '')));

  console.log(`✅  ${company.label}: ${jobs.length} total | ${securityJobs.length} security | ${newJobs.length} new`);
  summary.push({ company: company.label, total: jobs.length, security: securityJobs.length, new: newJobs.length });

  for (const job of newJobs) {
    const entry = `- [ ] ${job.url} | ${company.label} | ${job.title} | ${job.location} | Found ${today} via staffing-scanner`;
    newEntries.push(entry);
    existingUrls.add(job.url.replace(/\/$/, ''));
  }
}

// ── Tier 2: Playwright ────────────────────────────────────────────────────────

if (playwrightCompanies.length > 0) {
  const browser = await sourceBrowser(RUNTIME,chromium).launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 },
  });

  for (const company of playwrightCompanies) {
    const page = await context.newPage();
    let jobs = [];

    try {
      jobs = await scrapeWithPlaywright(page, company);
    } catch (err) {
      console.warn(`⚠️  ${company.label}: scrape failed — ${err.message}`);
      summary.push({ company: company.label, status: 'error', message: err.message });
      await page.close();
      continue;
    }

    await page.close();

    if (jobs.length === 0) {
      console.warn(`⚠️  ${company.label}: 0 results — page may require JS interaction or selectors changed`);
    }

    const securityJobs = jobs.filter(j => (RUNTIME.source ? sourceMatches(RUNTIME,j.title,company.label) : SECURITY_REGEX.test(j.title)));
    const newJobs      = securityJobs.filter(j => !existingUrls.has(j.url.replace(/\/$/, '')));

    console.log(`✅  ${company.label}: ${jobs.length} total | ${securityJobs.length} security | ${newJobs.length} new`);
    summary.push({ company: company.label, total: jobs.length, security: securityJobs.length, new: newJobs.length });

    for (const job of newJobs) {
      const entry = `- [ ] ${job.url} | ${company.label} | ${job.title} | ${job.location} | Found ${today} via staffing-scanner`;
      newEntries.push(entry);
      existingUrls.add(job.url.replace(/\/$/, ''));
    }
  }

  await browser.close();
}

// ─── Write to pipeline.md ─────────────────────────────────────────────────────

if (newEntries.length === 0) {
  console.log('\n✨ No new security roles found across all staffing companies.');
} else {
  console.log(`\n📋 ${newEntries.length} new role(s) found:\n`);
  newEntries.forEach(e => console.log(e));

  if (!dryRun) {
    const pipeline = fs.readFileSync(PIPELINE_PATH, 'utf8');
    const header   = `\n## Staffing Scanner — ${today}\n\n`;
    fs.writeFileSync(PIPELINE_PATH, pipeline.trimEnd() + '\n' + header + newEntries.join('\n') + '\n');
    console.log(`\n✅ Written to pipeline.md`);
  } else {
    console.log('\n[dry-run] Not writing to pipeline.md');
  }
}

// ─── Summary ──────────────────────────────────────────────────────────────────

console.log('\n── Summary ──────────────────────────────────────────────');
summary.forEach(s => {
  if (s.status === 'error') console.log(`  ❌ ${s.company}: ${s.message}`);
  else console.log(`  ${s.company}: ${s.security} security jobs, ${s.new} new`);
});
