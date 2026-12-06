#!/usr/bin/env node
import { runtimeContext, rejectUnsupportedProfile } from './lib/runtime-context.mjs';
rejectUnsupportedProfile(runtimeContext(import.meta.url), 'jd-prefilter');
/**
 * jd-prefilter.mjs — Eligibility pre-filter (regex fast-path + single AI eligibility call).
 *
 * Runs AFTER fetch-jds.mjs, BEFORE jd-evaluator agents.
 * Scans fetched JD files for hard disqualifiers and marks
 * ineligible entries [~] in pipeline.md — saving evaluator tokens for
 * roles that can actually proceed.
 *
 * Architecture:
 *   1. CITIZENSHIP_RE fast-path: obvious "must be a US citizen / no sponsorship" strings.
 *      Instant skip — no AI needed.
 *   2. Single aiEligibilityCheck() call: reads candidate constraints from config/profile.yml
 *      and evaluates ALL remaining eligibility signals (sponsorship nuance, clearance,
 *      experience, location, role-type) holistically in one Haiku call per JD.
 *      Returns: { eligible, reason, role_type }
 *
 * Usage:
 *   node jd-prefilter.mjs             # filter all fetched [ ] entries
 *   node jd-prefilter.mjs --dry-run   # preview without writing
 *   node jd-prefilter.mjs --verbose   # print details for each entry
 *   node jd-prefilter.mjs --skip-ai   # regex-only (no Haiku calls)
 */

import fs             from 'fs';
import path           from 'path';
import { execSync }   from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PIPELINE  = path.join(__dirname, 'data/pipeline.md');
const JDS_DIR   = path.join(__dirname, 'jds');
const DRY_RUN   = process.argv.includes('--dry-run');
const VERBOSE   = process.argv.includes('--verbose');
const SKIP_AI   = process.argv.includes('--skip-ai');
const PIPELINE_CAP = 20;

// ── Haiku AI helper ───────────────────────────────────────────────────────────

let aiErrors = 0;

function askHaiku(prompt) {
  try {
    return execSync(
      `claude -p ${JSON.stringify(prompt)} --model claude-haiku-4-5-20251001`,
      { timeout: 25000, encoding: 'utf8' }
    ).trim().toUpperCase();
  } catch {
    aiErrors++;
    return null; // caller decides how to handle null
  }
}

// Extract a relevant excerpt from a JD for a focused AI question.
// keywords: array of strings to anchor the search window.
function excerpt(jdText, keywords, windowChars = 1800) {
  const pattern = new RegExp(keywords.join('|'), 'is');
  const m = jdText.match(pattern);
  if (m) {
    const start = Math.max(0, m.index - 200);
    return jdText.slice(start, start + windowChars);
  }
  return jdText.slice(-windowChars); // fallback: tail of JD
}

// ── AI checks ─────────────────────────────────────────────────────────────────

// Single comprehensive eligibility check — reads candidate constraints from profile.yml
// and evaluates the full JD holistically in one Haiku call.
// Returns: { eligible: boolean, reason: string, role_type: "CONTRACT" | "FULL_TIME" }
function aiEligibilityCheck(jdText, profileYml) {
  const jdExcerpt = jdText.slice(0, 2000);
  const prompt = `You are evaluating whether a job posting is eligible for a specific candidate to apply to.

CANDIDATE REQUIREMENTS (from profile):
${profileYml}

JOB POSTING:
${jdExcerpt}

Evaluate these questions holistically:
1. Does this role require the candidate to have something they don't have (citizenship, active clearance, more years than they have)?
2. Is this role based in a location where the candidate could work (US-based remote OK, UK/EU-only remote NOT OK, on-site anywhere OK if candidate can relocate)?
3. Is the employment type contract or full-time?

Note: The candidate has a valid work visa. "No visa sponsorship" is NOT a blocker — they don't need sponsorship. Only flag sponsorship if the role requires the candidate to already be a US citizen or green card holder.

Respond with JSON only:
{"eligible": true/false, "reason": "one line if not eligible, empty string if eligible", "role_type": "CONTRACT" or "FULL_TIME"}`;

  let raw;
  try {
    raw = execSync(
      `claude -p ${JSON.stringify(prompt)} --model claude-haiku-4-5-20251001`,
      { timeout: 25000, encoding: 'utf8' }
    ).trim();
  } catch {
    aiErrors++;
    return { eligible: true, reason: '', role_type: 'FULL_TIME' }; // fail open on error
  }

  try {
    // Strip markdown code fences if present
    const jsonStr = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/, '').trim();
    const parsed = JSON.parse(jsonStr);
    return {
      eligible:   parsed.eligible  !== false,
      reason:     parsed.reason    || '',
      role_type:  parsed.role_type === 'CONTRACT' ? 'CONTRACT' : 'FULL_TIME',
    };
  } catch {
    aiErrors++;
    return { eligible: true, reason: '', role_type: 'FULL_TIME' }; // fail open on parse error
  }
}

// ── URL → JD filename ─────────────────────────────────────────────────────────

function urlToJdFile(url) {
  let m;

  m = url.match(/greenhouse\.io\/([^/]+)\/jobs\/(\d+)/i);
  if (m) return path.join(JDS_DIR, `greenhouse-${m[2]}.md`);

  m = url.match(/[?&]gh_jid=(\d+)/i);
  if (m) return path.join(JDS_DIR, `greenhouse-${m[1]}.md`);

  m = url.match(/ashbyhq\.com\/([^/?]+)\/([0-9a-f-]{36})/i);
  if (m) return path.join(JDS_DIR, `ashby-${m[2]}.md`);

  m = url.replace(/\/apply\/?$/, '').match(/lever\.co\/([^/?]+)\/([0-9a-f-]{36})/i);
  if (m) return path.join(JDS_DIR, `lever-${m[2]}.md`);

  m = url.match(/linkedin\.com\/jobs\/view\/.*?[/-](\d{7,})\/?(?:\?|$)/i) ||
      url.match(/linkedin\.com\/jobs\/view\/.*?[/-](\d{7,})\/?$/i);
  if (m) return path.join(JDS_DIR, `linkedin-${m[1]}.md`);

  m = url.match(/smartrecruiters\.com\/([^/]+)\/(\d+)/i);
  if (m) return path.join(JDS_DIR, `smartrecruiters-${m[2]}.md`);

  m = url.match(/dice\.com\/job-detail\/([0-9a-f-]+)/i);
  if (m) return path.join(JDS_DIR, `dice-${m[1]}.md`);

  return null;
}

// ── Hard disqualifier patterns (regex fast-path) ──────────────────────────────

// Obvious citizenship/no-sponsorship language — no AI needed for these
const CITIZENSHIP_RE = [
  /must\s+be\s+a?\s*(US|U\.S\.)\s+citizen/i,
  /requires?\s+(US|U\.S\.)\s+citizenship/i,
  /(US|U\.S\.)\s+citizen(ship)?\s+required/i,
  /\bgreen\s*card\s+required\b/i,
  /\bpermanent\s+resident\s+required\b/i,
  /authorized\s+to\s+work\s+in\s+the\s+US\s+without\s+sponsorship/i,
  /does\s+not\s+sponsor\s+(work\s+)?(visas?|authorization)/i,
  /cannot\s+sponsor\s+(work\s+)?(visas?|authorization)/i,
  /will\s+not\s+sponsor\s+(work\s+)?(visas?|authorization)/i,
  /unable\s+to\s+(provide\s+)?sponsor\s+(work\s+)?(visas?|authorization)/i,
  /no\s+visa\s+sponsorship/i,
  /not\s+able\s+to\s+sponsor\s+(work\s+)?(visas?|authorization)/i,
  /sponsorship\s+(is\s+)?not\s+(available|offered|provided)/i,
  /\bH[\-\s]?1B\s+sponsorship\s+(is\s+)?not\s+(available|offered|provided|supported)\b/i,
  /citizenship\s+required/i,
  /must\s+be\s+a\s+US\s+national/i,
  /\bITAR\b.{0,60}\b(citizen|citizenship|national|person)\b/i,
  /\b(ITAR|EAR)\s+compliance\s+requires?\s+(US|U\.S\.)\s+cit/i,
  /export\s+control.{0,80}US\s+cit/i,
];

// (Old per-gate regex banks removed — all non-obvious eligibility logic is now handled
//  holistically by aiEligibilityCheck() which reads candidate constraints from profile.yml.
//  CITIZENSHIP_RE above is the only fast-path — it catches strings so explicit that no AI
//  interpretation is needed.)

// ── Main ──────────────────────────────────────────────────────────────────────

// Load candidate profile once — passed into every AI eligibility call
const PROFILE_YML_PATH = path.join(__dirname, 'config/profile.yml');
const profileYml = fs.existsSync(PROFILE_YML_PATH)
  ? fs.readFileSync(PROFILE_YML_PATH, 'utf8')
  : '(profile.yml not found — AI will use general eligibility judgment)';

const pipelineRaw = fs.readFileSync(PIPELINE, 'utf8');
const lines = pipelineRaw.split('\n');

const currentQueued = lines.filter(l =>
  /^- \[→\]/.test(l) || /^- \[→C\]/.test(l)
).length;

const freshLines = lines.map((line, idx) => ({ line, idx }))
  .filter(({ line }) => /^- \[ \]/.test(line));

console.log(`\njd-prefilter — Eligibility Gate (regex + AI)`);
console.log(`════════════════════════════════════════════`);
console.log(`Fresh [ ] entries:    ${freshLines.length}`);
console.log(`Currently queued:     ${currentQueued} / ${PIPELINE_CAP}`);
if (SKIP_AI) console.log(`⚠️  --skip-ai: regex-only mode`);

let filtered = 0;
let passed = 0;
let noJd = 0;
const reasons = {
  regex_fast_path: 0,
  ai_ineligible:   0,
};
const roleTypeCounts = { CONTRACT: 0, FULL_TIME: 0 };
const contractDetected = [];
const newLines = [...lines];
let processedCount = 0;
const CHECKPOINT_INTERVAL = 30;

for (const { line, idx } of freshLines) {
  const urlMatch = line.match(/https?:\/\/\S+/);
  if (!urlMatch) continue;
  const url = urlMatch[0].replace(/[|>)\]]+$/, '');

  const jdFile = urlToJdFile(url);
  if (!jdFile || !fs.existsSync(jdFile)) {
    noJd++;
    if (VERBOSE) console.log(`  ⬜ no JD:      ${url.slice(0, 60)}`);
    continue;
  }

  const jdText = fs.readFileSync(jdFile, 'utf8');

  // ── Fast-path: obvious citizenship / explicit no-sponsorship strings ──────

  if (CITIZENSHIP_RE.some(re => re.test(jdText))) {
    if (!DRY_RUN) newLines[idx] = line.replace('- [ ]', '- [~]') + ' INELIGIBLE: citizenship_required';
    reasons.regex_fast_path++;
    filtered++;
    if (VERBOSE) console.log(`  ❌ citizenship(regex): ${url.slice(0, 55)}`);
    continue;
  }

  // ── Single AI eligibility + role-type call ────────────────────────────────

  if (!SKIP_AI) {
    if (VERBOSE) process.stdout.write(`  🤖 eligibility AI: ${url.slice(0, 46)} … `);
    const result = aiEligibilityCheck(jdText, profileYml);
    if (!result.eligible) {
      const reasonTag = result.reason ? result.reason.slice(0, 80) : 'ineligible (ai)';
      if (!DRY_RUN) newLines[idx] = line.replace('- [ ]', '- [~]') + ` INELIGIBLE: ${reasonTag}`;
      reasons.ai_ineligible++;
      filtered++;
      if (VERBOSE) console.log(`❌ ${result.reason}`);
      continue;
    }
    // Eligible — record role type for downstream use
    const roleType = result.role_type;
    if (roleType === 'CONTRACT') contractDetected.push(url);
    roleTypeCounts[roleType] = (roleTypeCounts[roleType] || 0) + 1;
    passed++;
    if (VERBOSE) console.log(`✅ ${roleType.padEnd(9)}`);
  } else {
    // --skip-ai mode: regex-only, pass everything that survived CITIZENSHIP_RE
    passed++;
    if (VERBOSE) console.log(`  ✅ (skip-ai)   ${url.slice(0, 52)}`);
  }

  // Checkpoint write every CHECKPOINT_INTERVAL entries to survive timeout/kill
  processedCount++;
  if (!DRY_RUN && filtered > 0 && processedCount % CHECKPOINT_INTERVAL === 0) {
    fs.writeFileSync(PIPELINE, newLines.join('\n'));
    if (VERBOSE) console.log(`  💾 checkpoint at ${processedCount}/${freshLines.length}`);
  }
}

// Write updated pipeline.md
if (!DRY_RUN && filtered > 0) {
  fs.writeFileSync(PIPELINE, newLines.join('\n'));
}


console.log(`\nResults:`);
console.log(`  ✅ Passed:    ${passed}  (proceed to JD eval)`);
console.log(`  ❌ Filtered:  ${filtered}`);
console.log(`     citizenship/regex:  ${reasons.regex_fast_path}`);
console.log(`     ai_ineligible:      ${reasons.ai_ineligible}`);
console.log(`  ⬜ No JD file: ${noJd}  (fetch pending or failed)`);
console.log(`  🔎 Contract detected: ${contractDetected.length} (AI-classified)`);
console.log(`     FULL_TIME: ${roleTypeCounts.FULL_TIME || 0}  CONTRACT: ${roleTypeCounts.CONTRACT || 0}`);
if (!SKIP_AI) console.log(`  🤖 AI errors:  ${aiErrors} (${aiErrors > 5 ? '⚠️  AI may be down — results may be unreliable' : 'OK'})`);

const remainingCapSlots = PIPELINE_CAP - currentQueued;
if (passed > remainingCapSlots) {
  console.log(`\n⚠️  Cap: ${remainingCapSlots} slot(s) remain. ${passed - remainingCapSlots} entries stay [ ] for next run.`);
}

if (!DRY_RUN && filtered > 0) {
  console.log(`\n✅ pipeline.md updated — ${filtered} entries marked [~]`);
} else if (DRY_RUN) {
  console.log(`\n(dry-run — no changes written)`);
}
