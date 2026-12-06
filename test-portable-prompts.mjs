#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const failures = [];

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

function relative(file) {
  return path.relative(root, file).replaceAll(path.sep, '/');
}

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function fail(file, rule, line = null) {
  failures.push(`${relative(file)}${line ? `:${line}` : ''} [${rule}]`);
}

function scanPattern(file, rule, pattern) {
  const lines = read(file).split(/\r?\n/);
  lines.forEach((line, index) => {
    pattern.lastIndex = 0;
    if (pattern.test(line)) fail(file, rule, index + 1);
  });
}

function requirePattern(file, rule, pattern) {
  if (!pattern.test(read(file))) fail(file, rule);
}

function requireEvery(file, rule, patterns) {
  const content = read(file);
  if (patterns.some((pattern) => !pattern.test(content))) fail(file, rule);
}

const claudeAgents = [
  'jd-fetcher.md',
  'jd-haiku-screener.md',
  'jd-evaluator.md',
  'pre-research.md',
  'resume-writer.md',
  'resume-writer-contract.md',
  'cover-letter-writer.md',
  'humanize.md',
  'interview-prep.md',
  'interview-prep-refresh.md',
  'verifier-fixer.md',
  'verifier-fixer-ft.md',
  'verifier-fixer-contract.md',
  'portal-scanner.md',
].map((name) => path.join(root, '.claude/agents', name));

const codexAgents = [
  'cover-letter-writer.toml',
  'humanize.toml',
  'jd-evaluator.toml',
  'jd-fetcher.toml',
  'jd-haiku-screener.toml',
  'portal-scanner.toml',
  'verifier-fixer.toml',
  'verifier-fixer-ft.toml',
  'verifier-fixer-contract.toml',
].map((name) => path.join(root, '.codex/agents', name));

const commands = [
  'pipeline.md',
  'wave.md',
  'verify.md',
  'self-learn.md',
  'scan.md',
  'dedup.md',
].map((name) => path.join(root, '.claude/commands', name));

const modes = [
  '_shared.md',
  'pipeline.md',
  'pdf.md',
  'apply.md',
  'research-phase.md',
  'interview-prep.md',
  'self-learning.md',
  'scan.md',
].map((name) => path.join(root, 'modes', name));

const skillsAndRules = [
  '.claude/rules/resume-generation.md',
  '.claude/skills/career-ops/SKILL.md',
  '.claude/skills/job-scan/SKILL.md',
  '.agents/skills/career-ops/SKILL.md',
  '.agents/skills/job-scan/SKILL.md',
  '.agents/skills/source-command-dedup/SKILL.md',
  '.agents/skills/source-command-scan/SKILL.md',
  '.agents/skills/source-command-self-learn/SKILL.md',
].map((name) => path.join(root, name));

const resumeSurfaces = walk(path.join(root, 'skills/resume')).filter((file) =>
  /\.(?:md|js|mjs|toml)$/i.test(file),
);
const portableSurfaces = [
  ...resumeSurfaces,
  ...claudeAgents,
  ...codexAgents,
  ...commands,
  ...modes,
  ...skillsAndRules,
];

for (const file of portableSurfaces) {
  if (!fs.existsSync(file)) {
    fail(file, 'missing portable surface');
    continue;
  }

  scanPattern(
    file,
    'absolute user path',
    /(?:\/mnt\/[a-z]\/Users\/[^/\s`)"']+|[A-Z]:\\Users\\[^\\\s`)"']+|\/Users\/[^/\s`)"']+|\/home\/[^/\s`)"']+)/i,
  );
  scanPattern(
    file,
    'embedded email identity',
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  );
  scanPattern(
    file,
    'embedded phone identity',
    /(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/,
  );
  scanPattern(
    file,
    'embedded portfolio identity',
    /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in\/[A-Za-z0-9_-]{3,}|[A-Za-z0-9.-]+\.github\.io(?:\/[A-Za-z0-9_.~/-]*)?)/i,
  );
  scanPattern(
    file,
    'fixed employer count',
    /\b(?:(?:all|exactly|first|top)\s+)?(?:four|4|three|3)\s+(?:employers|companies|employment entries)\b|\b(?:four|4)-employer\b/i,
  );
  scanPattern(
    file,
    'fixed output root',
    /\b(?:write|save|store|emit|place|render)(?:[\w\s-]{0,50})\b(?:under|to|in)\s+`?(?:reports?|outputs?|staging|interviews?|applications?)\/`?/i,
  );
  scanPattern(
    file,
    'embedded candidate identity',
    /\b(?:candidate|applicant)(?:'s)?\s+(?:full\s+)?name\s*(?:is|:|=)\s*(?!\[|context\b)[A-Z][A-Za-z'-]+(?:\s+[A-Z][A-Za-z'-]+)+|\b(?:customized|written|prepared)\s+for\s+[A-Z][A-Za-z'-]+(?:\s+[A-Z][A-Za-z'-]+)+|\bframe\s+[A-Z][A-Za-z'-]+(?:\s+[A-Z][A-Za-z'-]+)*\s+as\b/,
  );
}

const runtimeIdentityTokens = new Set();
const cwdUser = root.match(/\/Users\/([^/]+)\//i)?.[1];
const homeUser = root.match(/\/home\/([^/]+)\//i)?.[1];
for (const value of [
  cwdUser,
  homeUser,
  process.env.USER,
  process.env.USERNAME,
  ...(process.env.CAREER_OPS_PORTABILITY_BANNED_TOKENS ?? '').split(','),
]) {
  const token = value?.trim();
  if (
    token &&
    token.length >= 4 &&
    !/^(?:root|runner|ubuntu|user|admin|administrator)$/i.test(token)
  ) {
    runtimeIdentityTokens.add(token);
  }
}

for (const file of portableSurfaces) {
  if (!fs.existsSync(file)) continue;
  const lines = read(file).split(/\r?\n/);
  for (const token of runtimeIdentityTokens) {
    lines.forEach((line, index) => {
      if (line.toLocaleLowerCase().includes(token.toLocaleLowerCase())) {
        fail(file, 'source username/identity token', index + 1);
      }
    });
  }
}

for (const file of [...claudeAgents, ...codexAgents]) {
  requireEvery(file, 'missing candidate-context bootstrap', [
    /node candidate-context\.mjs --json/,
    /cv\.md/,
    /config\/profile\.yml/,
    /config\/documents\.yml/,
  ]);
}

const generalSecuritySurfaces = [
  ...claudeAgents,
  path.join(root, 'skills/resume/resume-workflow.md'),
  path.join(root, 'skills/resume/resume-tailoring.md'),
  path.join(root, 'skills/resume/resume-tailoring-contract-role.md'),
  path.join(root, 'skills/resume/cover-letter.md'),
  path.join(root, 'skills/resume/application-answers.md'),
];
for (const file of generalSecuritySurfaces) {
  const content = read(file);
  if (
    /\b(?:AppSec|CISO|bug bounty|threat model|vulnerabilit|security research)\b/i.test(
      content,
    ) &&
    !/(?:conditional security|security branch|only when[^.\n]{0,100}security|when[^.\n]{0,100}indicates security)/i.test(
      content,
    )
  ) {
    fail(file, 'unconditional security-only policy');
  }
}

for (const file of modes) {
  const nonemptyLines = read(file).split(/\r?\n/).filter((line) => line.trim()).length;
  if (nonemptyLines > 18) fail(file, 'stale mode policy body');
  requirePattern(file, 'mode missing canonical pointer', /canonical|compatibility/i);
}
for (const file of commands.filter((file) => !file.replaceAll('\\', '/').endsWith('/pipeline.md'))) {
  const nonemptyLines = read(file).split(/\r?\n/).filter((line) => line.trim()).length;
  if (nonemptyLines > 28) fail(file, 'duplicated command policy body');
  requirePattern(file, 'command missing canonical pointer', /canonical|compatibility/i);
}
for (const file of skillsAndRules.filter((file) =>
  file.includes('/source-command-'),
)) {
  const nonemptyLines = read(file).split(/\r?\n/).filter((line) => line.trim()).length;
  if (nonemptyLines > 16) fail(file, 'duplicated alias policy body');
  requirePattern(file, 'alias missing canonical pointer', /canonical|compatibility/i);
}

const workflow = path.join(root, 'skills/resume/resume-workflow.md');
const tailoring = path.join(root, 'skills/resume/resume-tailoring.md');
const contractTailoring = path.join(
  root,
  'skills/resume/resume-tailoring-contract-role.md',
);
const contractLayout = path.join(root, 'skills/resume/resume-layout-contract.md');
const coverLetter = path.join(root, 'skills/resume/cover-letter.md');
const answers = path.join(root, 'skills/resume/application-answers.md');
const pipeline = path.join(root, '.claude/commands/pipeline.md');
const safeLearning = path.join(root, '.claude/commands/self-learn.md');

requireEvery(tailoring, 'canonical XYZ/action-result rules missing', [
  /X\/Y\/Z formula/i,
  /outcome/i,
  /method/i,
  /XYZ completeness audit/i,
]);
requireEvery(tailoring, 'canonical keyword/bolding/ATS rules missing', [
  /Top 10 JD Keywords/i,
  /Selective Bolding Rules/i,
  /keyword coverage audit/i,
  /ATS Rules/i,
]);
requireEvery(workflow, 'canonical factuality rules missing', [
  /factual/i,
  /Never fabricate|never invent/i,
  /source/i,
]);
requireEvery(workflow, 'full-time/contract rules missing', [
  /Full-time resumes: maximum 2 pages/i,
  /Contract submission resumes: 3-6 pages/i,
]);
requireEvery(contractTailoring, 'contract Environment-line rules missing', [
  /Environment Line/i,
  /Required Per Engagement/i,
  /Three-Placement Rule/i,
]);
requireEvery(contractLayout, 'contract layout page/order rules missing', [
  /3.?6 pages/i,
  /Summary.*Skills.*Configured Evidence.*Experience/is,
]);
if (/contract-submission template puts\s+Experience before Skills/i.test(read(contractLayout))) {
  fail(contractLayout, 'contradictory contract section order');
}
requireEvery(workflow, 'configurable evidence rules missing', [
  /context\.evidence\.include/,
  /context\.evidence\.title/,
  /affinity/i,
  /omit/i,
]);
requireEvery(coverLetter, 'cover-letter structure/factuality rules missing', [
  /Hook selection/i,
  /why this company/i,
  /closing signal/i,
  /Do not invent/i,
  /verify-cover-letter\.mjs/,
]);
requireEvery(answers, 'application-answer rules missing', [
  /STAR\+R/i,
  /character limits/i,
  /Work authorization/i,
  /Manual submission only/i,
]);
requireEvery(workflow, 'verification/retry rules missing', [
  /verifier/i,
  /Retry/i,
  /partial failure/i,
]);
requireEvery(pipeline, 'pipeline continuity/final table rules missing', [
  /Discovery/i,
  /JD fetch and quality/i,
  /Evaluation/i,
  /Pre-research/i,
  /Rendering/i,
  /Verification and retry/i,
  /Required final table/i,
  /partial failures/i,
]);
requireEvery(pipeline, 'manual-submission boundary missing', [
  /never logs into a\s+portal/i,
  /never[\s\S]{0,120}submit/i,
  /never[\s\S]{0,200}recurring scans/i,
]);
requireEvery(safeLearning, 'safe-learning boundary missing', [
  /candidate-local/i,
  /must not autonomously rewrite shared prompts/i,
  /explicit current user approval/i,
  /separate review/i,
]);

if (failures.length) {
  console.error(`Portable prompt checks failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`Portable prompt checks passed (${portableSurfaces.length} surfaces).`);
}
