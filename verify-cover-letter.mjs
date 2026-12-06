#!/usr/bin/env node
import { assertCandidateMasterReady, assertCandidateArtifactDirectory } from './lib/candidate-config.mjs';
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';
/**
 * verify-cover-letter.mjs — Post-generation cover letter verification
 *
 * Checks cover-letter.md for structural, language, and signature issues
 * that slip past resume verification.
 *
 * Usage:
 *   node verify-cover-letter.mjs <dir>        # verify one directory
 *   node verify-cover-letter.mjs --all        # verify all application dirs
 *   node verify-cover-letter.mjs <dir> -v     # verbose (show passes too)
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  loadCandidateConfig,
  resolveContainedPath,
} from './lib/candidate-config.mjs';
import { listRoleDirectories } from './verify-resume.mjs';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const PROJECT_ROOT = RUNTIME.workspaceRoot;

let totalFails  = 0;
let totalPasses = 0;

export function verifyCoverLetterDirectory(dir, config, { verbose = false } = {}) {
  assertCandidateMasterReady(config);
  dir = assertCandidateArtifactDirectory(config, dir);
  if (config.artifacts.cover_letter !== true) {
    throw new Error('Artifact cover_letter is disabled in config/documents.yml.');
  }
  const company = path.basename(path.dirname(dir));
  const role    = path.basename(dir);
  const label   = `${company}/${role}`;
  const fails   = [];
  const passes  = [];

  const clPath = path.join(dir, 'cover-letter.md');
  const files  = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  const clPdf  = files.find(f => f.endsWith('-Cover-Letter.pdf'));

  if (!fs.existsSync(clPath)) {
    fails.push('cover-letter.md NOT FOUND');
    printResults(label, fails, passes, verbose);
    return fails.length;
  }

  const cl      = fs.readFileSync(clPath, 'utf-8');
  const lines   = cl.split('\n');
  const clLower = cl.toLowerCase();
  const dearIdx = lines.findIndex(l => l.trim().startsWith('Dear '));

  // ── 1. H1 name header ────────────────────────────────────────────────────────
  const firstLine = lines[0]?.trim() || '';
  const expectedHeader = `# ${config.header.name.toLocaleUpperCase()}`;
  if (firstLine === expectedHeader) {
    passes.push('H1 name header correct');
  } else if (firstLine.toLocaleLowerCase().includes(config.header.name.toLocaleLowerCase())) {
    fails.push(`Name not in H1 format — got: "${firstLine}" (must be "${expectedHeader}")`);
  } else {
    fails.push(`First line is not candidate name — got: "${firstLine.slice(0, 60)}"`);
  }

  // ── 2. Em dashes ─────────────────────────────────────────────────────────────
  const emDashCount = (cl.match(/\u2014/g) || []).length;
  if (emDashCount > 0) fails.push(`${emDashCount} em dash(es) (—) — banned everywhere`);
  else passes.push('No em dashes');

  // ── 3. Double hyphens ────────────────────────────────────────────────────────
  const doubleHyphen = lines.filter(l => l.includes(' -- ') && !l.startsWith('---')).length;
  if (doubleHyphen > 0) fails.push(`${doubleHyphen} double hyphen(s) ( -- ) — banned`);
  else passes.push('No double hyphens');

  // ── 4. Space-hyphen-space clause connectors ──────────────────────────────────
  // Exempt only the exact target title in the canonical header slot; scan all prose.
  let targetTitle = null;
  try {
    const evaluationPath = path.join(dir, 'evaluation.json');
    if (fs.existsSync(evaluationPath)) {
      const title = JSON.parse(fs.readFileSync(evaluationPath, 'utf-8'))?.title;
      if (typeof title === 'string' && title.trim()) targetTitle = title.trim();
    } else if (path.relative(path.join(config.paths.output_root, 'roles'), path.dirname(dir)) !== '') {
      targetTitle = role; // legacy company/exact-role folder
    }
  } catch {} // Unreadable metadata grants no punctuation exemption.
  const titleLineIndex = lines.findIndex((line, index) => index > 0 && line.trim());
  const titleLine = lines[titleLineIndex]?.trim();
  const canonicalTitle = firstLine === expectedHeader && targetTitle && (
    titleLine === `**${targetTitle}**`
    || (config.header.location && titleLine === `**${targetTitle} | ${config.header.location}**`)
  );
  const spaceHyphen = lines.filter((l, index) => !(canonicalTitle && index === titleLineIndex) && / [a-z]+ - [a-z]+/i.test(l) && !/https?:/.test(l)).length;
  if (spaceHyphen > 0) fails.push(`${spaceHyphen} possible space-hyphen-space clause connector(s)`);
  else passes.push('No space-hyphen-space connectors');

  // ── 5. Banned closings before signature ──────────────────────────────────────
  const bannedClosings = ['sincerely,', 'best regards,', 'warm regards,', 'kind regards,', 'yours sincerely', 'best,\n'];
  const foundClosings  = bannedClosings.filter(b => clLower.includes(b));
  if (foundClosings.length > 0) fails.push(`Banned closing(s): ${foundClosings.map(b => `"${b.trim()}"`).join(', ')}`);
  else passes.push('No banned closings');

  // ── 6. Banned filler closings ────────────────────────────────────────────────
  const fillerClosings = ['i look forward to hearing', 'thank you for your consideration', 'thank you for considering'];
  const foundFillers   = fillerClosings.filter(f => clLower.includes(f));
  if (foundFillers.length > 0) fails.push(`Banned filler closing(s): ${foundFillers.map(f => `"${f}"`).join(', ')}`);
  else passes.push('No filler closings');

  // ── 7. Banned opener phrases ─────────────────────────────────────────────────
  const bannedPhrases = [
    'i am writing to express',
    'passionate about',
    'excited to join',
    'excited to apply',
    'proven track record',
    'demonstrated expertise',
    'thrilled to',
    'fast-paced environment',
    "i've always admired",
    "i have always admired",
    'your mission resonates',
    'leveraged',
    'spearheaded',
    'innovative approach',
    'cutting-edge',
  ];
  const foundBanned = bannedPhrases.filter(p => clLower.includes(p));
  if (foundBanned.length > 0) fails.push(`Banned phrase(s): ${foundBanned.map(p => `"${p}"`).join(', ')}`);
  else passes.push('No banned phrases');

  // ── 8. Salutation present ────────────────────────────────────────────────────
  if (cl.includes('Dear ')) passes.push('Salutation (Dear ...) present');
  else fails.push('Missing salutation — "Dear ..." not found');

  // ── 9. P1 must not open with "I" ─────────────────────────────────────────────
  if (dearIdx >= 0) {
    for (let i = dearIdx + 1; i < lines.length; i++) {
      const p1 = lines[i].trim();
      if (!p1) continue;
      if (p1.startsWith('I ') || p1 === 'I') {
        fails.push('P1 opens with "I" — first word of opening paragraph is banned');
      } else {
        passes.push('P1 does not open with "I"');
      }
      break;
    }
  }

  // ── 10. Unfilled placeholders ────────────────────────────────────────────────
  const placeholders = [
    '[company name]', '[role title]', '[city, state]',
    '[hiring manager', '[department', '[your name]',
    'month d, yyyy', 'lorem ipsum',
  ];
  const foundPlaceholders = placeholders.filter(p => clLower.includes(p));
  if (foundPlaceholders.length > 0) fails.push(`Unfilled placeholder(s): ${foundPlaceholders.join(', ')}`);
  else passes.push('No unfilled placeholders');

  // ── 11-13. Signature — configured contact values ─────────────────────────────
  const contactValues = [
    config.contact.email,
    config.contact.phone,
    ...config.contact.links.map(link => link.text),
  ].filter(Boolean);
  for (const value of contactValues) {
    if (cl.includes(value)) passes.push(`Configured signature value present: ${value}`);
    else fails.push(`Configured signature value missing: ${value}`);
  }

  // ── 14. Address block target present ─────────────────────────────────────────
  const hasAddressTarget = cl.includes('Hiring Team') ||
    (lines.some(l => /^Dear [A-Z][a-z]/.test(l.trim()) && !l.includes('Hiring Team')));
  if (hasAddressTarget) passes.push('Address block target present');
  else fails.push('Address block target missing (no "Hiring Team" or named hiring manager)');

  // ── 15. Paragraph count (4–5 expected) ───────────────────────────────────────
  // Count non-empty paragraphs between salutation and signature
  let inBody = false;
  let paraCount = 0;
  let prevBlank = true;
  for (const line of lines) {
    const t = line.trim();
    if (!inBody && t.startsWith('Dear ')) { inBody = true; continue; }
    if (!inBody) continue;
    // Stop at signature (line with just a name or email)
    if (contactValues.some(value => t.includes(value))) break;
    if (t.length > 0 && prevBlank) paraCount++;
    prevBlank = t.length === 0;
  }
  if (paraCount >= 4 && paraCount <= 5) passes.push(`Paragraph count: ${paraCount} (good)`);
  else if (paraCount > 0) fails.push(`Paragraph count: ${paraCount} — expected 4–5`);

  // ── 16. PDF exists ───────────────────────────────────────────────────────────
  if (!config.artifacts.pdf) {
    passes.push('Cover Letter PDF check skipped: artifacts.pdf is disabled');
  } else if (clPdf) {
    passes.push(`Cover Letter PDF found: ${clPdf}`);
  } else {
    fails.push('Cover Letter PDF not found (*-Cover-Letter.pdf)');
  }

  // ── 17. Bold in first line (name must be H1, not **bold**) ──────────────────
  if (lines[0]?.includes('**')) fails.push('Name uses **bold** instead of # H1 — will break PDF rendering');
  else passes.push('Name is H1 not bold');

  // ── 18. AI vocabulary detection (humanization check) ────────────────────────
  const aiVocab = [
    'delve', 'tapestry', 'meticulous', 'meticulously', 'embark',
    'testament to', 'underscore', 'nuanced', 'pivotal', 'robust',
    'multifaceted', 'transformative', 'groundbreaking', 'revolutionary',
    'foster', 'harness the power', 'streamline', 'unlock', 'seamless',
    'vibrant', 'dynamic', 'holistic', 'synergy', 'paradigm', 'actionable',
    'thought-provoking', 'resonate', 'elevate', 'empower', 'revolutionize',
    'catalyze', 'orchestrate', 'bolster', 'amplify', 'utilize',
    'facilitate', 'landscape', 'realm', 'cornerstone', 'navigate',
    'crucially,', 'importantly,', 'notably,', 'ultimately,', 'subsequently,',
    'it is important to note', "it's worth noting", 'needless to say',
    'first and foremost', 'in conclusion,', 'in summary,', 'to summarize,',
    'all things considered', 'at the end of the day', 'not just a',
    'not only does this', 'studies have shown', 'experts argue',
    'best practices', 'move the needle', 'game changer', 'drive business value',
    'thought leadership', 'as we have seen', 'as previously mentioned',
  ];
  const foundAiWords = aiVocab.filter(w => clLower.includes(w));
  if (foundAiWords.length > 0) {
    fails.push(`AI vocabulary detected (humanize agent needed): ${foundAiWords.slice(0, 5).map(w => `"${w}"`).join(', ')}${foundAiWords.length > 5 ? ` +${foundAiWords.length - 5} more` : ''}`);
  } else {
    passes.push('No AI vocabulary patterns detected');
  }

  printResults(label, fails, passes, verbose);
  return fails.length;
}

function printResults(label, fails, passes, verbose) {
  const status = fails.length === 0 ? '✅ PASS' : `❌ FAIL (${fails.length})`;
  console.log(`\n${status} — ${label}`);
  fails.forEach(f => console.log(`  ✗ ${f}`));
  if (verbose) passes.forEach(p => console.log(`  ✓ ${p}`));
  totalFails  += fails.length;
  totalPasses += passes.length;
}

// ── Entry point ───────────────────────────────────────────────────────────────

async function main() {
  const config = loadCandidateConfig(PROJECT_ROOT, {
    artifact: 'cover_letter',
    requireCv: true,
  });
  const rawArgs = RUNTIME.args;
  const verbose = rawArgs.includes('--verbose') || rawArgs.includes('-v');
  const args = rawArgs.filter(arg => !arg.startsWith('-'));

  if (rawArgs.includes('--all') || args.length === 0) {
    for (const dir of listRoleDirectories(config)) {
      if (fs.existsSync(path.join(dir, 'cover-letter.md'))) {
        verifyCoverLetterDirectory(dir, config, { verbose });
      }
    }
  } else {
    const dir = resolveContainedPath(
      config.paths.output_root,
      path.resolve(RUNTIME.workspaceRoot, args[0]),
      'Role output directory',
    );
    verifyCoverLetterDirectory(dir, config, { verbose });
  }

  console.log(`\n${'═'.repeat(50)}`);
  console.log(`Cover Letter Verification: ${totalPasses} passed, ${totalFails} failed`);
  if (totalFails > 0) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message || error);
    process.exit(1);
  });
}
