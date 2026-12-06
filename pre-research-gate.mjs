#!/usr/bin/env node
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';
import { loadCandidateConfig } from './lib/candidate-config.mjs';
/**
 * pre-research-gate.mjs -- Phase between eval and pre-research.
 *
 * Reads all queued [->] and [->C] pipeline entries, extracts top-10 JD keywords
 * from their prefetched jds/ files, and counts keyword overlap with cv.md.
 *
 * Roles with >= 3/10 overlap -> PASS (launch full pre-research agent)
 * Roles with <  3/10 overlap -> SKIP (resume-writer handles Stage 1-2 inline)
 * Roles with no jds/ file    -> PASS (cannot gate without text; full research)
 *
 * Writes results to data/pre-research-gate.md for Claude to read before
 * launching pre-research agents.
 *
 * Usage:
 *   node pre-research-gate.mjs              # run gate
 *   node pre-research-gate.mjs --dry-run    # preview without writing
 *   node pre-research-gate.mjs --threshold=4  # override threshold (default: 3)
 */

import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const __dirname = RUNTIME.workspaceRoot;
const PIPELINE   = path.join(__dirname, 'data/pipeline.md');
const CV         = path.join(__dirname, 'cv.md');
const JDS_DIR    = path.join(__dirname, 'jds');
const GATE_OUT   = path.join(__dirname, 'data/pre-research-gate.md');
const DRY_RUN    = RUNTIME.args.includes('--dry-run');
if(!RUNTIME.legacy) loadCandidateConfig(RUNTIME.workspaceRoot,{requireCv:true});
lockRuntime(RUNTIME, {write: !DRY_RUN});

const thresholdArg = RUNTIME.args.find(a => a.startsWith('--threshold='));
const THRESHOLD  = thresholdArg ? parseInt(thresholdArg.split('=')[1]) : 3;
const TOP_N      = 10;

// Common words that carry no technical signal
const STOPWORDS = new Set([
  'the','and','for','are','you','our','with','this','that','have','from',
  'they','will','your','been','has','its','not','but','what','can','all',
  'was','were','their','there','than','then','when','more','into','also',
  'each','both','some','such','most','about','other','over','after','before',
  'within','across','through','between','during','under','should','would',
  'could','these','those','which','while','where','being','make','made',
  'help','work','team','role','join','good','great','strong','well','new',
  'high','best','use','used','using','just','like','want','need','look',
  'build','building','built','develop','developing','developed','create',
  'creating','created','ensure','ensuring','support','supporting','manage',
  'managing','provide','providing','take','taking','drive','driving','lead',
  'leading','maintain','maintaining','implement','implementing','design',
  'designing','identify','identifying','define','defining','deliver',
  'delivering','enable','enabling','collaborate','collaborating','partner',
  'partnering','grow','growing','learn','learning','improve','improving',
  'company','position','candidate','experience','skills','ability','knowledge',
  'background','preferred','required','requirements','qualifications','plus',
  'bonus','nice','including','related','similar','relevant','minimum','least',
  'years','year','time','full','part','remote','hybrid','onsite','office',
  'location','city','state','country','apply','application','hiring','hire',
  'opportunity','opportunities','applicant','applicants','services','solutions',
  'business','product','products','platform','platforms','system','systems',
  'process','processes','data','internal','external','global','strategic',
]);

// Extract top-N technical keywords from JD text by frequency
function extractKeywords(text) {
  const tokens = text.toLowerCase().split(/[^a-z0-9]+/);
  const freq = {};
  for (const tok of tokens) {
    if (tok.length < 4) continue;
    if (STOPWORDS.has(tok)) continue;
    if (/^\d+$/.test(tok)) continue;
    freq[tok] = (freq[tok] || 0) + 1;
  }
  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_N)
    .map(([word]) => word);
}

// Count how many JD keywords appear in cv.md (substring match, case-insensitive)
function countOverlap(keywords, cvText) {
  const cvLower = cvText.toLowerCase();
  return keywords.filter(kw => cvLower.includes(kw)).length;
}

// Build URL -> jds/ file map from prefetched files
const urlToJdsFile = {};
if (fs.existsSync(JDS_DIR)) {
  for (const file of fs.readdirSync(JDS_DIR).filter(f => f.endsWith('.md'))) {
    const filePath = workspaceFile(RUNTIME,'jds',file);
    const raw = fs.readFileSync(filePath, 'utf8');
    const urlMatch = raw.match(/^\*\*URL:\*\*\s*(https?:\/\/[^\s]+)/m);
    if (urlMatch) urlToJdsFile[urlMatch[1].trim()] = filePath;
  }
}

const cvText   = fs.readFileSync(CV, 'utf8');
const pipeline = fs.readFileSync(PIPELINE, 'utf8');

// Find all queued entries: [->] full-time, [->C] contract
const ARROW = '\u2192';
const queuedLines = pipeline.split('\n').filter(l =>
  l.startsWith('- [' + ARROW + ']') || l.startsWith('- [' + ARROW + 'C]')
);

if (queuedLines.length === 0) {
  console.log('No queued [->] or [->C] entries -- nothing to gate');
  process.exit(0);
}

const passEntries = [];
const skipEntries = [];
const today = new Date().toISOString().split('T')[0];

for (const line of queuedLines) {
  const urlMatch = line.match(/https?:\/\/[^\s|]+/);
  if (!urlMatch) continue;
  const url = urlMatch[0].trim();

  const parts   = line.split('|').map(s => s.trim());
  const company = parts[1] || 'Unknown';
  const role    = parts[2] || 'Unknown';
  const marker  = line.includes(ARROW + 'C') ? '[' + ARROW + 'C]' : '[' + ARROW + ']';

  const jdsFile = urlToJdsFile[url];
  if (!jdsFile) {
    // No prefetched JD (browser-fallback URL) -- pass through for full research
    passEntries.push({ url, company, role, marker, overlap: 'N/A', note: 'no jds/ file' });
    continue;
  }

  const raw    = fs.readFileSync(workspaceFile(RUNTIME,jdsFile), 'utf8');
  const sepIdx = raw.indexOf('\n---\n');
  const jdText = (sepIdx >= 0 ? raw.slice(sepIdx + 5) : raw).trim();

  const keywords = extractKeywords(jdText);
  const overlap  = countOverlap(keywords, cvText);

  if (overlap >= THRESHOLD) {
    passEntries.push({ url, company, role, marker, overlap: overlap + '/' + TOP_N, keywords });
  } else {
    skipEntries.push({ url, company, role, marker, overlap: overlap + '/' + TOP_N, keywords });
  }
}

// ── Output ─────────────────────────────────────────────────────────────────────

console.log('');
console.log('PRE-RESEARCH GATE RESULTS');
console.log('Threshold: ' + THRESHOLD + '/' + TOP_N + ' keyword overlap');
console.log('Queued: ' + queuedLines.length + '  |  PASS: ' + passEntries.length + '  |  SKIP: ' + skipEntries.length);
console.log('');

if (passEntries.length > 0) {
  console.log('PASS -- launch pre-research agents:');
  passEntries.forEach(e => {
    const note = e.note ? ' (' + e.note + ')' : '';
    console.log('  ' + e.marker + ' ' + e.company + ' / ' + e.role + '  [overlap: ' + e.overlap + ']' + note);
  });
}
if (skipEntries.length > 0) {
  console.log('');
  console.log('SKIP -- resume-writer runs Stage 1-2 inline (no pre-research agent):');
  skipEntries.forEach(e => {
    console.log('  ' + e.marker + ' ' + e.company + ' / ' + e.role + '  [overlap: ' + e.overlap + ']  kw: ' + (e.keywords || []).join(', '));
  });
}

if (!DRY_RUN) {
  const outLines = [
    '# Pre-Research Gate Results',
    '**Generated:** ' + today,
    '**Threshold:** ' + THRESHOLD + '/' + TOP_N + ' keyword overlap',
    '**Queued:** ' + queuedLines.length + ' | **PASS:** ' + passEntries.length + ' | **SKIP:** ' + skipEntries.length,
    '',
    '## PASS -- Full Pre-Research (launch pre-research agents)',
    ...(passEntries.length > 0
      ? passEntries.map(e => '- ' + e.marker + ' ' + e.url + ' | ' + e.company + ' | ' + e.role + ' | overlap: ' + e.overlap)
      : ['*(none)*']),
    '',
    '## SKIP -- Inline Research (resume-writer handles Stage 1-2 directly)',
    ...(skipEntries.length > 0
      ? skipEntries.map(e => '- ' + e.marker + ' ' + e.url + ' | ' + e.company + ' | ' + e.role + ' | overlap: ' + e.overlap)
      : ['*(none)*']),
    '',
  ];
  fs.writeFileSync(GATE_OUT, outLines.join('\n'));
  console.log('Written: data/pre-research-gate.md');
}

process.exit(0);
