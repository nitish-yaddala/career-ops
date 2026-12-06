#!/usr/bin/env node
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';
/**
 * dedup-pipeline.mjs — Pre-evaluation dedup for pipeline.md
 *
 * Marks pipeline entries as [~] (already seen) before evaluation runs,
 * so agents skip duplicates and focus only on genuinely new roles.
 *
 * Checks each pending URL against:
 *   1. job-fingerprints.md  (evaluated / applied / skipped)
 *   2. reports/             (report file exists for this job ID)
 *   3. data/applications.md (applied rows)
 *   4. SKIP-*.md files in reports/
 *   5. scan-history.tsv     (rows with status = applied / evaluated / skipped_*)
 *
 * Usage:
 *   node dedup-pipeline.mjs           # dry-run: prints summary, no writes
 *   node dedup-pipeline.mjs --apply   # writes changes to pipeline.md
 *   node dedup-pipeline.mjs --clean   # also removes [~] lines from pipeline.md
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const __dirname = RUNTIME.workspaceRoot;
const DRY_RUN       = !RUNTIME.args.includes('--apply') && !RUNTIME.args.includes('--clean');
lockRuntime(RUNTIME, {write: !DRY_RUN});
const CLEAN         = RUNTIME.args.includes('--clean');
const VERBOSE       = RUNTIME.args.includes('--verbose') || RUNTIME.args.includes('-v');
const APPLIED_CHECK = RUNTIME.args.includes('--applied-check');

// --clean removes [~] lines entirely, destroying the audit trail.
// Require --force to prevent accidental data loss.
if (CLEAN && !RUNTIME.args.includes('--force')) {
  console.error('ERROR: --clean requires --force to prevent accidental audit-trail destruction.');
  console.error('Usage: node dedup-pipeline.mjs --clean --force');
  console.error('       Use --apply to mark duplicates as [~] (safe, preserves history)');
  process.exit(1);
}

const PIPELINE_PATH     = path.join(__dirname, 'data/pipeline.md');
const FINGERPRINTS_PATH = path.join(__dirname, 'data/job-fingerprints.md');
const APPLICATIONS_PATH = path.join(__dirname, 'data/applications.md');
const HISTORY_PATH      = path.join(__dirname, 'data/scan-history.tsv');
const REPORTS_DIR       = path.join(__dirname, 'reports');
const JDS_DIR           = path.join(__dirname, 'jds');

// ── Company + title fingerprint (cross-portal dedup) ─────────────────────────

function normalizeCompany(name) {
  return (name || '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|co|group|technologies|solutions|systems|services|labs|ai|hq)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function normalizeTitle(title) {
  return (title || '')
    .toLowerCase()
    .replace(/\b(senior|sr|junior|jr|lead|staff|principal|associate|mid|mid-level|level [ivx]+|i+$)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function makeFingerprint(company, title) {
  const c = normalizeCompany(company);
  const t = normalizeTitle(title);
  if (!c || !t) return null;
  return `${c}|||${t}`;
}

// Extract company slug from ATS URL when inline metadata has no company name.
// Returns a raw slug (pre-normalization) or null if unrecognized.
function companyFromUrl(url) {
  if (!url) return null;
  // Greenhouse: greenhouse.io/{company}/jobs/  or  boards.greenhouse.io/{company}/jobs/
  let m = url.match(/greenhouse\.io\/([^/]+)\/jobs\//i);
  if (m) return m[1];
  // Ashby: ashbyhq.com/{company}/
  m = url.match(/ashbyhq\.com\/([^/?]+)/i);
  if (m) return m[1];
  // Lever: lever.co/{company}/
  m = url.match(/lever\.co\/([^/?]+)/i);
  if (m) return m[1];
  // Workday: {company}.wd1.myworkdayjobs.com  or  {company}.myworkdayjobs.com
  m = url.match(/^https?:\/\/([^.]+)\.[^.]*\.myworkdayjobs\.com/i);
  if (m) return m[1];
  // SmartRecruiters: careers.smartrecruiters.com/{Company}/
  m = url.match(/smartrecruiters\.com\/([^/?]+)/i);
  if (m) return m[1];
  // Workable: apply.workable.com/{company}/  or  jobs.workable.com/view/{id}/{company}
  m = url.match(/workable\.com\/([^/?]+)/i);
  if (m && m[1] !== 'view') return m[1];
  // Rippling: ats.rippling.com/{company}
  m = url.match(/rippling\.com\/([^/?]+)/i);
  if (m) return m[1];
  return null;
}

// ── JD file lookup (for applied-company enrichment) ──────────────────────────

function findJdFile(url) {
  // Greenhouse numeric ID
  let m = url.match(/\/jobs\/(\d{5,})/);
  if (m) return path.join(JDS_DIR, `greenhouse-${m[1]}.md`);
  m = url.match(/[?&]gh_jid=(\d+)/);
  if (m) return path.join(JDS_DIR, `greenhouse-${m[1]}.md`);
  // LinkedIn
  m = url.match(/linkedin\.com\/jobs\/view\/[^?#/]*?(\d{7,})/);
  if (m) return path.join(JDS_DIR, `linkedin-${m[1]}.md`);
  // isecjobs
  m = url.match(/isecjobs\.com\/job\/[^/]+-(\d{4,})/);
  if (m) return path.join(JDS_DIR, `isecjobs-${m[1]}.md`);
  // Ashby UUID
  m = url.match(/ashbyhq\.com\/[^/]+\/([0-9a-f-]{36})/i);
  if (m) return path.join(JDS_DIR, `ashby-${m[1].toLowerCase()}.md`);
  // Lever UUID
  m = url.match(/lever\.co\/[^/]+\/([0-9a-f-]{36})/i);
  if (m) return path.join(JDS_DIR, `lever-${m[1].toLowerCase()}.md`);
  return null;
}

function extractJdMeta(url) {
  const f = findJdFile(url);
  if (!f || !fs.existsSync(f)) return { company: null, title: null };
  try {
    const head = fs.readFileSync(f, 'utf8').slice(0, 500);
    // JD header format: "# Title — Company"
    const m = head.match(/^#\s+(.+?)\s*[—–-]+\s*(.+)/m);
    if (m) return { title: m[1].trim(), company: m[2].trim() };
  } catch { /* skip */ }
  return { company: null, title: null };
}

// Token-based company matching: "Sony/PlayStation" ≈ "PlayStation Global"
// Splits both normalized names into 4+-char tokens and checks for common token.
function companyTokenMatch(norm1, norm2) {
  if (!norm1 || !norm2) return false;
  if (norm1 === norm2) return true;
  if (norm1.includes(norm2) || norm2.includes(norm1)) return true;
  const chunk = s => s.match(/.{4,}/g) || [];
  const t1 = chunk(norm1); const t2 = chunk(norm2);
  return t1.some(t => norm2.includes(t)) || t2.some(t => norm1.includes(t));
}

// Expanded company extractor: domain-level + workable slug
function companyFromUrlExpanded(url) {
  const ats = companyFromUrl(url);
  if (ats) return ats;
  // Known job-board domains to skip
  const skipDomains = new Set(['linkedin','indeed','glassdoor','builtin','dice','isecjobs',
    'greenhouse','lever','ashby','workday','smartrecruiters','workable','jobvite','icims',
    'breezy','myworkdayjobs','rippling','wellfound','angellist','remotive','weworkremotely']);
  let m = url.match(/^https?:\/\/(?:www\.|careers\.|jobs\.)?([a-z0-9-]+)\.(?:com|io|ai|co)\b/i);
  if (m && !skipDomains.has(m[1].toLowerCase())) return m[1].replace(/-/g, '');
  // Workable: jobs.workable.com/view/ID/role-at-company
  m = url.match(/workable\.com\/view\/[^/]+\/[^/]+-at-([^/?#\s]+)/i);
  if (m) return m[1].replace(/-/g, '');
  return null;
}

// ── Extract job ID from URL ───────────────────────────────────────────────────

function extractJobId(url) {
  if (!url) return null;
  // Greenhouse: /jobs/1234567890
  let m = url.match(/\/jobs\/(\d{5,})/);
  if (m) return m[1];
  // Custom-domain Greenhouse: ?gh_jid=1234567890 (e.g. careers.withwaymo.com/jobs?gh_jid=...)
  m = url.match(/[?&]gh_jid=(\d+)/);
  if (m) return m[1];
  // Ashby / Lever: UUID
  m = url.match(/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (m) return m[1].toLowerCase();
  // Workday: _ReqID-suffix or _ReqID at end
  m = url.match(/_([A-Z]\d{4,})(?:-\d+)?(?:[_?]|$)/);
  if (m) return m[1];
  // Generic numeric ID at end
  m = url.match(/[_\-\/](\d{5,})(?:[_\-\?]|$)/);
  if (m) return m[1];
  return null;
}

function normalizeUrl(url) {
  // Preserve gh_jid before stripping query params. Custom-domain GH jobs embed the job ID in
  // ?gh_jid=123 instead of /jobs/123 — without this, all custom-domain URLs collapse to the
  // same base path and both lose their identity and falsely collide with each other.
  const ghJid = url.match(/[?&]gh_jid=(\d+)/)?.[1];
  let u = url.split('?')[0].replace(/\/apply\/?$/, '').toLowerCase().trim();
  // Oracle Cloud ATS: different subdomains (jpmc-dev6, jpmc-dev8, etc.) are the same ATS instance.
  u = u.replace(/^(https?:\/\/)[^.]+\.(fa\.oraclecloud\.com\/)/, '$1_oracle_.$2');
  // Re-attach gh_jid as canonical identifier so custom-domain GH URLs remain distinct per job
  // and can cross-match against standard job-boards.greenhouse.io/company/jobs/ID entries.
  if (ghJid && !/\/jobs\/\d/.test(u)) u += `?gh_jid=${ghJid}`;
  return u;
}

// ── Load known-seen URLs / IDs ────────────────────────────────────────────────

const seenUrls         = new Set();
const seenIds          = new Set();
const seenFingerprints = new Set(); // company+title cross-portal dedup

// 1. job-fingerprints.md
if (fs.existsSync(FINGERPRINTS_PATH)) {
  for (const line of fs.readFileSync(FINGERPRINTS_PATH, 'utf8').split('\n')) {
    const m = line.match(/https?:\/\/[^\s|]+/);
    if (m) {
      seenUrls.add(normalizeUrl(m[0]));
      const id = extractJobId(m[0]);
      if (id) seenIds.add(id);
    }
  }
}

// 2. reports/ directory — extract job IDs from filenames + report content
if (fs.existsSync(REPORTS_DIR)) {
  for (const file of fs.readdirSync(REPORTS_DIR)) {
    if (!file.endsWith('.md')) continue;
    const fullPath = path.join(REPORTS_DIR, file);
    try {
      const content = fs.readFileSync(fullPath, 'utf8');
      // Read URL line from report header
      const m = content.match(/\*\*URL:\*\*\s*(https?:\/\/[^\s\n]+)/);
      if (m) {
        seenUrls.add(normalizeUrl(m[1]));
        const id = extractJobId(m[1]);
        if (id) seenIds.add(id);
      }
    } catch { /* skip unreadable */ }
  }
}

// 3. applications.md — URL column
if (fs.existsSync(APPLICATIONS_PATH)) {
  for (const line of fs.readFileSync(APPLICATIONS_PATH, 'utf8').split('\n')) {
    const m = line.match(/https?:\/\/[^\s|]+/);
    if (m) {
      seenUrls.add(normalizeUrl(m[0]));
      const id = extractJobId(m[0]);
      if (id) seenIds.add(id);
    }
  }
}

// 4. applications.md — company+title fingerprints from the table rows
if (fs.existsSync(APPLICATIONS_PATH)) {
  for (const line of fs.readFileSync(APPLICATIONS_PATH, 'utf8').split('\n')) {
    // Table row format: | # | date | Company | Role | ...
    const cols = line.split('|').map(c => c.trim());
    if (cols.length >= 5 && cols[1]?.match(/^\d+$/)) {
      const fp = makeFingerprint(cols[3], cols[4]);
      if (fp) seenFingerprints.add(fp);
    }
  }
}

// 5. reports/ — extract company+title from report headers
if (fs.existsSync(REPORTS_DIR)) {
  for (const file of fs.readdirSync(REPORTS_DIR)) {
    if (!file.endsWith('.md')) continue;
    try {
      const content = fs.readFileSync(path.join(REPORTS_DIR, file), 'utf8').slice(0, 500);
      const companyM = content.match(/\*\*Company:\*\*\s*([^\n]+)/);
      const titleM   = content.match(/\*\*(?:Role|Position|Title):\*\*\s*([^\n]+)/);
      if (companyM && titleM) {
        const fp = makeFingerprint(companyM[1], titleM[1]);
        if (fp) seenFingerprints.add(fp);
      }
    } catch { /* skip */ }
  }
}

// 6. scan-history.tsv — NOT used for eval dedup.
// scan-history tracks scan-level dedup (already-in-pipeline URLs).
// Evaluation dedup comes from job-fingerprints.md + reports/ + applications.md above.
// Adding scan-history "added" entries here would be circular (those ARE the new roles to evaluate).

// 7. pipeline.md processed entries — [x], [xC], [→], [→C], [→M], [!]
//    This is the most important source: if a URL was already evaluated/queued/generated,
//    it must never re-enter as [ ] from a new scan. Scale AI dup was caused by this gap.
//    We load these BEFORE the main pass so intra-pipeline dedup is correct.
const raw   = fs.readFileSync(PIPELINE_PATH, 'utf8');
const lines = raw.split('\n');

// [~h] = Haiku soft-skip (poor match score, recoverable) — treated as seen so re-scans don't reset it,
// but distinguishable from hard [~] skips (ineligible/expired). Reset to [ ] manually to re-evaluate.
const PROCESSED_MARKERS = ['- [x]', '- [xC]', '- [→]', '- [→C]', '- [→M]', '- [!]', '- [~]', '- [~h]'];
for (const line of lines) {
  if (!PROCESSED_MARKERS.some(m => line.startsWith(m))) continue;
  const urlMatch = line.match(/https?:\/\/[^\s|]+/);
  if (!urlMatch) continue;
  const u = urlMatch[0].trim();
  seenUrls.add(normalizeUrl(u));
  const id = extractJobId(u);
  if (id) seenIds.add(id);
  // Extract fingerprint from pipe-delimited or comment format
  const pipeM = line.match(/https?:\/\/[^\s|]+\s*\|\s*([^|]*?)\s*\|\s*([^|]+)/);
  let fpC = null, fpT = null;
  if (pipeM) {
    fpC = pipeM[1].trim() || companyFromUrl(u);
    fpT = pipeM[2].trim();
  } else {
    const commentM = line.match(/<!--\s*(.+?)\s*[—–-]\s*(.+?)\s*\|/);
    if (commentM) { fpC = commentM[1]; fpT = commentM[2]; }
  }
  const fp = makeFingerprint(fpC, fpT);
  if (fp) seenFingerprints.add(fp);
}

// ── Applied-role index (for --applied-check cross-portal dedup) ──────────────
// Maps normalizedCompany → Set<normalizedTitle> for Applied/Interview/Offer/Responded rows.
const appliedRoles = new Map();
if (APPLIED_CHECK && fs.existsSync(APPLICATIONS_PATH)) {
  const ACTIVE = new Set(['applied', 'interview', 'offer', 'responded']);
  for (const line of fs.readFileSync(APPLICATIONS_PATH, 'utf8').split('\n')) {
    const cols = line.split('|').map(c => c.trim());
    // | # | date | Company | Role | score/ROI | status | pdf | report | notes
    if (cols.length < 7 || !cols[1]?.match(/^\d+$/)) continue;
    const status = (cols[6] || '').toLowerCase();
    if (![...ACTIVE].some(s => status.includes(s))) continue;
    const co = normalizeCompany(cols[3]);
    const ti = normalizeTitle(cols[4]);
    if (!co) continue;
    if (!appliedRoles.has(co)) appliedRoles.set(co, new Set());
    if (ti) appliedRoles.get(co).add(ti);
  }
}

let totalPending = 0;
let dupCount     = 0;
let freshCount   = 0;
const dupDetails = [];
const reasonCounts = { 'url-match': 0, 'id-match': 0, 'fingerprint': 0, 'applied-check': 0 };

const newLines = lines.map(line => {
  // Only process fresh entries. All other statuses pass through unchanged:
  //   - [~] already deduped
  //   - [→] evaluated HOT/WARM, queued for generation — DO NOT touch
  //   - [→M] evaluated HOT/WARM at Amazon/Microsoft/Google, master resume — DO NOT touch
  //   - [x] generated, complete
  //   - [!] fetch failed
  if (!line.startsWith('- [ ]')) return line;
  totalPending++;

  const urlMatch = line.match(/https?:\/\/[^\s|]+/);
  if (!urlMatch) return line;

  const url      = urlMatch[0].trim();
  const normUrl  = normalizeUrl(url);
  const jobId    = extractJobId(url);

  // Extract company+title from pipe-delimited scanner format: URL | Company | Role Title | ...
  // Also handles legacy HTML comment format: <!-- Company — Title | ... -->
  let fpCompany = null, fpTitle = null;
  const pipeM = line.match(/https?:\/\/[^\s|]+\s*\|\s*([^|]*?)\s*\|\s*([^|]+)/);
  if (pipeM) {
    fpCompany = pipeM[1].trim() || companyFromUrl(url); // fallback: extract slug from ATS URL
    fpTitle   = pipeM[2].trim();
  } else {
    const commentM = line.match(/<!--\s*(.+?)\s*[—–-]\s*(.+?)\s*\|/);
    if (commentM) { fpCompany = commentM[1]; fpTitle = commentM[2]; }
  }
  const fingerprint = makeFingerprint(fpCompany, fpTitle);

  const isDup =
    seenUrls.has(normUrl) ||
    (jobId && seenIds.has(jobId)) ||
    (fingerprint && seenFingerprints.has(fingerprint));

  if (isDup) {
    dupCount++;
    const reasonKey = seenUrls.has(normUrl) ? 'url-match'
      : jobId && seenIds.has(jobId) ? 'id-match' : 'fingerprint';
    const reason = reasonKey === 'id-match' ? `id-match:${jobId}`
      : reasonKey === 'fingerprint' ? `fingerprint:${fingerprint}` : 'url-match';
    reasonCounts[reasonKey]++;
    dupDetails.push({ url, reason, line });
    if (CLEAN) return null; // remove line entirely
    return line.replace('- [ ]', '- [~]'); // mark as seen
  }

  // ── Applied-company cross-check ───────────────────────────────────────────
  // Only when --applied-check is set. Catches cross-portal duplicates where the
  // same role was already applied to via a different URL (e.g., LinkedIn vs isecjobs).
  if (APPLIED_CHECK && appliedRoles.size > 0) {
    // Resolve company: prefer inline metadata, then URL slug, then JD file
    let co = normalizeCompany(fpCompany || companyFromUrlExpanded(url) || '');
    let ti = normalizeTitle(fpTitle || '');
    if (!co || !ti) {
      const jd = extractJdMeta(url);
      if (!co && jd.company) co = normalizeCompany(jd.company);
      if (!ti && jd.title)   ti = normalizeTitle(jd.title);
    }

    if (co) {
      // Find any applied-company entry whose normalized name shares a token with co
      for (const [appliedCo, appliedTitles] of appliedRoles) {
        if (!companyTokenMatch(co, appliedCo)) continue;
        // Company match found — now check role similarity
        const sameRole = ti && [...appliedTitles].some(at => {
          if (!at) return false;
          // Shared 4+-char tokens indicate same role family
          const words1 = (at.match(/[a-z]{4,}/g) || []);
          const words2 = (ti.match(/[a-z]{4,}/g) || []);
          const set1 = new Set(words1);
          return words2.filter(w => set1.has(w)).length >= 2;
        });
        if (sameRole) {
          const reason = `applied-check:${appliedCo}`;
          reasonCounts['applied-check']++;
          dupDetails.push({ url, reason, line });
          dupCount++;
          if (CLEAN) return null;
          return line.replace('- [ ]', '- [~]');
        }
      }
    }
  }

  freshCount++;
  // Register this fresh entry so cross-portal dupes later in the file are caught
  seenUrls.add(normUrl);
  if (jobId) seenIds.add(jobId);
  if (fingerprint) seenFingerprints.add(fingerprint);
  return line;
});

// ── Output ────────────────────────────────────────────────────────────────────

console.log('');
console.log('dedup-pipeline — Pre-Evaluation Dedup');
console.log('═'.repeat(50));
console.log(`Total pending (- [ ]):  ${totalPending}`);
console.log(`Duplicates found:       ${dupCount}`);
console.log(`  url-match:            ${reasonCounts['url-match']}  (exact URL)`);
console.log(`  id-match:             ${reasonCounts['id-match']}  (same job ID, different URL)`);
console.log(`  fingerprint:          ${reasonCounts['fingerprint']}  (same company+title, different portal)`);
if (APPLIED_CHECK) {
console.log(`  applied-check:        ${reasonCounts['applied-check']}  (cross-portal: already Applied same role)`);
}
console.log(`Fresh (need eval):      ${freshCount}`);
console.log('');

const showAll = VERBOSE || dupCount <= 20;
if (dupCount > 0) {
  const limit = showAll ? dupDetails.length : 20;
  console.log(`${showAll ? 'All' : 'Sample'} duplicates (${Math.min(dupCount, limit)}):`);
  for (const { url, reason } of dupDetails.slice(0, limit)) {
    const short = url.length > 80 ? url.slice(0, 77) + '...' : url;
    console.log(`  [~] ${short}  (${reason})`);
  }
  if (!showAll && dupDetails.length > 20) {
    console.log(`  ... and ${dupDetails.length - 20} more  (use --verbose to see all)`);
  }
  console.log('');
}

if (DRY_RUN) {
  console.log('Dry-run mode — no changes written.');
  console.log('Run with --apply to mark duplicates as [~] in pipeline.md');
  console.log('Run with --applied-check --apply to also catch cross-portal applied-role dupes');
  console.log('Run with --clean to remove duplicate lines entirely');
  console.log('Run with --verbose / -v to see all duplicates');
} else {
  const filtered = newLines.filter(l => l !== null);
  fs.copyFileSync(PIPELINE_PATH, PIPELINE_PATH + '.bak');
  fs.writeFileSync(PIPELINE_PATH, filtered.join('\n'));
  const action = CLEAN ? 'removed' : 'marked [~]';
  console.log(`✅ ${dupCount} duplicates ${action} in pipeline.md`);
  console.log(`   ${freshCount} fresh entries remain as - [ ]`);
  console.log('   Backup saved to pipeline.md.bak');
}
